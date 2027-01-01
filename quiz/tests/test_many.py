#!/usr/bin/env python3
"""Layout and logic with a full living room: 14 simulated phones (plain HTTP clients of the hub's wire
protocol) with long names, 4 teams. TV driven with the keyboard.

    python3 tests/test_many.py
"""
import http.client, json, os, sys, tempfile, threading, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="quiz-many-")
NAMES = ["Александра", "Константин", "Мама", "Дядя Серёжа", "Екатерина Вторая", "Вячеслав", "Оля", "Бабушка Нина",
         "Святослав", "Кристина", "Адам", "Максимилиан", "Лёша", "Женя из 5-го «Б»"]


def post(path, body):
    req = urllib.request.Request(HUB + path, data=json.dumps(body).encode(), method="POST", headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        return {"ok": False, "error": str(e)}


class Sim:
    def __init__(self, code, name):
        self.code, self.name, self.view = code, name, None
        j = post("/api/rooms/%s/join" % code, {"name": name})
        self.id, self.key = j["id"], j["key"]
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self):
        c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=60)
        c.request("GET", "/api/rooms/%s/stream?id=%s&key=%s" % (self.code, self.id, self.key))
        r = c.getresponse()
        while True:
            line = r.readline()
            if not line:
                return
            if line.startswith(b"data:"):
                m = json.loads(line[5:].decode())
                if m.get("view"):
                    self.view = m["view"]

    def send(self, type_, value):
        return post("/api/rooms/%s/event" % self.code, {"id": self.id, "key": self.key, "view_id": self.view["id"], "type": type_, "value": value})


def main():
    make_pack(TMP)
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            tv = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1).new_page(); watch(tv, "tv")
            tv.goto("file://" + SRC + "?hub=" + HUB + LANGQ)
            wait(lambda: fid(tv) == "phones"); press(tv, "Enter")
            code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
            sims = [Sim(code, n) for n in NAMES]
            check(wait(lambda: tv.locator(".qz-player").count() == 14), "14 players in the lobby")
            def lay(name):
                shot(tv, name)
                o, t = overflow(tv), small_text(tv)
                check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
                clip = tv.evaluate("""() => { const bad = []; const root = TV.current().root; const strip = root.querySelector('.qz-strip');
                  let limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
                  if (strip && !strip.hidden && strip.children.length) limit = strip.getBoundingClientRect().top;
                  root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll')) || el.closest('.is-hidden') || el.closest('.tv-scroll') || el.closest('.qz-board-rows') || el.classList.contains('is-hidden')) return; const r = el.getBoundingClientRect(); if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + ' > ' + Math.round(limit)); });
                  const s = strip && !strip.hidden ? strip.getBoundingClientRect() : null;
                  if (s) strip.querySelectorAll('*').forEach(el => { const r = el.getBoundingClientRect(); if (r.right > 1824 + 1) bad.push('strip item beyond the safe area: ' + el.textContent); });
                  return bad; }""")
                check(not clip, "layout %s: nothing runs into the hints or out of the safe area" % name, clip[:4])
            lay("40-lobby-14")
            explore(tv, "lobby with 14 players (scrolling grid)")
            goto_id(tv, "mode"); press(tv, "Enter", 3)
            check(tv.evaluate("Quiz.cfg.teams") == 4, "four teams")
            tv.wait_for_timeout(300); lay("40-lobby-14-teams")
            sizes = [0, 0, 0, 0]
            for p in tv.evaluate("Quiz.party.state()")["players"].values(): sizes[p["team"]] += 1
            check(sorted(sizes) == [3, 3, 4, 4], "14 players are spread 4/4/3/3 over four teams", sizes)
            tv.evaluate("Quiz.cfg.rounds = 'classic'")      # this test walks plain questions
            goto_id(tv, "len"); press(tv, "Enter", 2); goto_id(tv, "start"); press(tv, "Enter")
            wait(lambda: screen(tv) == "show")
            ph = lambda: tv.evaluate("Quiz.party._show.s.phase")
            rnd = lambda: tv.evaluate("(function(){var s=Quiz.party._show.s;return {right:s.q.right,kind:s.kind,i:s.i}})()")
            wait(lambda: ph() == "intro"); press(tv, "Enter"); wait(lambda: ph() == "read"); press(tv, "Enter"); wait(lambda: ph() == "answer")
            r = rnd()
            wait(lambda: all(s.view and s.view.get("type") == "choice" and s.view["id"].startswith("q0-") for s in sims))
            for i, s in enumerate(sims[:9]):
                s.send("answer", "o%d" % (r["right"] if i % 3 else (r["right"] + 1) % 4))
            check(wait(lambda: L("9 из 14", "9 of 14") in tv.inner_text(".qz-strip-label").lower()), "TV counts 9 of 14 answers", tv.inner_text(".qz-strip-label"))
            tv.wait_for_timeout(300); lay("41-answers-9-of-14")
            res = [s.send("answer", "o%d" % ((r["right"] + i) % 4)) for i, s in enumerate(sims[9:])]
            check(all(x.get("ok") for x in res), "the hub accepted the remaining answers", res)
            check(wait(lambda: ph() == "reveal"), "everyone in -> reveal")
            tv.wait_for_timeout(400); lay("41-reveal-14")
            g = tv.evaluate("Quiz.party.state()")
            for t in range(4):
                m = [p for p in g["players"].values() if p["team"] == t]
                check(abs(g["teamScores"][t] - sum(p["score"] for p in m) / len(m)) <= 0.5, "team %d: score is the average of %d members" % (t, len(m)))
            press(tv, "Enter"); wait(lambda: ph() == "scores"); tv.wait_for_timeout(1700); lay("41-scores-4-teams")
            # finish the team game from the pause menu, start an individual one for the long scoreboard
            press(tv, "Escape"); press(tv, "ArrowDown"); press(tv, "Enter"); wait(lambda: screen(tv) == "final"); tv.wait_for_timeout(3600); lay("42-final-4-teams")
            press(tv, "Enter"); wait(lambda: screen(tv) == "lobby"); goto_id(tv, "mode"); press(tv, "Enter")
            check(tv.evaluate("Quiz.cfg.teams") == 0, "back to «каждый за себя»")
            goto_id(tv, "start"); press(tv, "Enter"); wait(lambda: screen(tv) == "show")
            wait(lambda: ph() == "intro"); press(tv, "Enter"); wait(lambda: ph() == "read"); press(tv, "Enter"); wait(lambda: ph() == "answer")
            r = rnd(); wait(lambda: all(s.view and s.view.get("type") == "choice" and s.view["id"].startswith("q0-") for s in sims))
            for i, s in enumerate(sims):
                s.send("answer", "o%d" % (r["right"] if i % 2 == 0 else (r["right"] + 1 + i) % 4)); time.sleep(0.05)
            wait(lambda: ph() == "reveal"); press(tv, "Enter"); wait(lambda: ph() == "scores"); tv.wait_for_timeout(1700); lay("43-scores-14")
            press(tv, "Enter")
            # second question: positions change, then finish
            wait(lambda: ph() == "intro" and rnd()["i"] == 1); press(tv, "Enter"); wait(lambda: ph() == "read"); press(tv, "Enter"); wait(lambda: ph() == "answer")
            r = rnd(); wait(lambda: all(s.view and s.view.get("type") == "choice" and s.view["id"].startswith("q1-") for s in sims))
            for i, s in enumerate(sims):
                s.send("answer", "o%d" % (r["right"] if i % 2 == 1 else (r["right"] + 1) % 4)); time.sleep(0.03)
            wait(lambda: ph() == "reveal"); press(tv, "Enter"); wait(lambda: ph() == "scores"); tv.wait_for_timeout(1700); lay("43-scores-14-moved")
            check(tv.locator(".qz-row-move.is-up").count() >= 1, "position changes are marked on the scoreboard")
            press(tv, "Escape"); press(tv, "ArrowDown"); press(tv, "Enter"); wait(lambda: screen(tv) == "final"); tv.wait_for_timeout(3600); lay("44-final-14")
            check(tv.locator(".qz-rest-row").count() == 6 and L("ещё 5", "+5") in tv.inner_text(".qz-rest-more"), "final: places 4–9 listed, the rest counted")
            b.close()
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
