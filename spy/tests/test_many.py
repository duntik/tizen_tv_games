#!/usr/bin/env python3
"""A full living room: 13 simulated phones (plain HTTP clients of the hub's wire protocol) with long names.
12 play (the maximum), the 13th waits; 2 spies, 24 places, final vote with paged suspect lists. Layout checks
on every screen. TV driven with the keyboard.

    python3 tests/test_many.py
"""
import http.client, json, os, sys, tempfile, threading, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="spy-many-")
NAMES = ["Александра", "Константин", "Мама", "Дядя Серёжа", "Екатерина", "Вячеслав", "Оля", "Бабушка Нина",
         "Святослав", "Кристина", "Адам", "Максимилиан", "Женя из 5-го «Б»"]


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

    def opts(self):
        return [o["id"] if isinstance(o, dict) else o for o in (self.view or {}).get("options", [])]


def layout(tv, label):
    shot(tv, label, 1900 if ("reveal" in label or "final" in label or "scores" in label) else 500)
    t, o = small_text(tv), overflow(tv)
    check(not t and not o, "%s: no text under 28px, nothing outside the stage" % label, (t[:3], o[:3]))
    clip = tv.evaluate("""() => { const root = TV.current().root, bad = [];
      const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
      root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null) return; const r = el.getBoundingClientRect();
        if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
      return bad; }""")
    check(not clip, "%s: content does not run into the key hints" % label, clip[:3])


def main():
    make_pack(TMP)
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.SPY_TODAY = '2026-12-20';")
            tv = ctx.new_page(); watch(tv, "tv")
            tv.goto("file://" + SRC + "hub=" + HUB)
            wait(lambda: T("на связи", "connected") in hubchip(tv)); press(tv, "Enter")
            code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".sp-code").strip()))
            sims = [Sim(code, n) for n in NAMES]
            check(wait(lambda: tv.locator(".sp-player").count() == 13), "13 players in the lobby")
            check(T("первые 12", "first 12") in tv.inner_text(".sp-lobby-head"), "lobby warns that only 12 play a round")
            layout(tv, "a1-lobby-13")
            explore(tv, "lobby with 13")
            # options: 2 spies, 24 places, all sets
            goto_id(tv, "options"); press(tv, "Enter"); wait(lambda: screen(tv) == "options")
            goto_id(tv, "spies"); press(tv, "Enter")
            goto_id(tv, "field"); press(tv, "Enter")
            check("24" in tv.inner_text('.tv-screen:not([hidden]) [data-id="field"]'), "24 places")
            goto_id(tv, "sets"); press(tv, "Enter"); wait(lambda: screen(tv) == "sets")
            for sid in ["unusual", "kids", "newyear"]:
                goto_id(tv, "s-" + sid); press(tv, "Enter")
            check(tv.locator(".sp-set.is-on").count() == 5, "all five sets on")
            press(tv, "Escape"); press(tv, "Escape"); wait(lambda: screen(tv) == "lobby")
            layout(tv, "a2-lobby-options")
            goto_id(tv, "start"); press(tv, "Enter")
            check(wait(lambda: screen(tv) == "round"), "round starts")
            g = tv.evaluate("Spy.party.state()"); R = g["R"]
            check(len(R["roster"]) == 12 and len(R["spies"]) == 2 and len(R["field"]) == 24, "12 play, 2 spies, 24 places")
            waiting = [s for s in sims if s.id not in R["roster"]]
            check(len(waiting) == 1 and wait(lambda: waiting[0].view and waiting[0].view["type"] == "message"), "the 13th waits for the next round")
            roles = [R["roles_"][p] for p in R["roster"] if p not in R["spies"]]
            check(len(set(roles)) == min(len(roles), 8), "10 civilians: all 8 roles used, then repeated", (len(set(roles)), len(roles)))
            layout(tv, "a3-round-24")
            explore(tv, "round 24")
            playing = [s for s in sims if s.id in R["roster"]]
            wait(lambda: all(s.view and s.view.get("type") == "choice" for s in playing))
            # a spy opens the paged location list (24 -> 4 pages)
            spy = [s for s in playing if s.id == R["spies"][0]][0]
            spy.send("answer", "guess"); wait(lambda: "more" in spy.opts())
            first = spy.opts()[:6]; spy.send("answer", "more")
            check(wait(lambda: spy.opts()[:6] != first and "more" in spy.opts()), "spy: «Ещё ▶» shows the next page")
            check(T("из 4", "of 4") in spy.view["text"], "24 places = 4 pages", spy.view["text"])
            spy.send("answer", "cancel")
            # time up -> final vote: everyone names the first spy, with paging
            tv.evaluate("Spy.party.state().R.endsAt = Date.now() + 1000")
            check(wait(lambda: (tv.evaluate("Spy.party.state().R.vote") or {}).get("kind") == "fin", 5), "final vote")
            wait(lambda: all(s.view and s.view.get("title") == T("Время вышло!", "Time is up!") for s in playing))
            check(all("more" in s.opts() for s in playing), "11 suspects -> paged list on every phone")
            layout(tv, "a4-final-vote-12")
            target = R["spies"][0]
            for s in playing:
                s.send("answer", "P:" + (target if s.id != target else R["roster"][0] if R["roster"][0] != target else R["roster"][1]))
            check(wait(lambda: screen(tv) == "reveal", 10), "-> reveal")
            g = tv.evaluate("Spy.party.state()")
            gains = g["R"]["gains"]
            check(gains[target] == 0 and all(gains[p] == 1 for p in R["roster"] if p != target), "one spy caught: everyone else (incl. the other spy) +1")
            layout(tv, "a5-reveal-12")
            press(tv, "Enter"); wait(lambda: screen(tv) == "scores")
            layout(tv, "a6-scores-13")
            explore(tv, "scores 13")
            # finish the game quickly
            tv.evaluate("(function(){var g=Spy.party.state(); g.rounds=1; g.phase='reveal'; TV.replace('reveal');})()"); wait(lambda: screen(tv) == "reveal")
            press(tv, "Enter"); check(wait(lambda: screen(tv) == "final"), "final screen")
            layout(tv, "a7-final-13")
            explore(tv, "final 13")
            b.close()
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
