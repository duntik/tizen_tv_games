#!/usr/bin/env python3
"""«Насколько ты меня знаешь» / How Well Do You Know Me: playing together on real phones (the party phone page 1.9.0 with
its addendum: no re-render while typing, deadline-based timers).

Four phones with their clocks off by +30 s, -30 s, +2 s and -2 s; a 30 s question. While one phone types its guess
slowly (real key events), the hero answers and the others answer, change their answer and answer again — and:
  · the typing phone gets no new view at all, its field is the same element and keeps the text, caret and focus;
  · every phone's countdown matches the TV's (±1.2 s) before and after every answer, whatever the phone's clock;
  · a pause locks the field without a countdown, the resume brings the field back with what was typed and the time
    left on the TV;
  · the field never closes before the TV's question ends, and a guess sent in the last second counts;
  · in the reveal, a «Next» held down on one phone while another phone presses «Next» still counts; the hero's
    «Accept» tapped while the view updates is not lost.

    python3 tests/test_typing.py        (KNOWME_HUB=cs / KNOWME_HUB=lg: the C# / LG hub)
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="knowme-typing-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша"], ["Anna", "Ben", "Cara", "Dan"])
SKEWS = [30000, -30000, 2000, -2000]
CFG = {"mode": "crowd", "laps": 1, "rounds": 5, "wrounds": 3, "timer": 30, "depth": 0, "adult": False, "typos": True, "remote": False, "cats": None}
SKEW_JS = """(() => { const skew = %d, RD = Date, now = RD.now.bind(RD);
  function D(...a) { if (!(this instanceof D)) return new RD(now() + skew).toString(); return a.length ? new RD(...a) : new RD(now() + skew); }
  D.prototype = RD.prototype; D.now = () => now() + skew; D.UTC = RD.UTC; D.parse = RD.parse; window.Date = D;
  const ES = window.EventSource;            /* count the views this phone gets */
  window.__views = 0;
  window.EventSource = function (u, o) { const es = new ES(u, o);
    es.addEventListener('message', m => { try { if (JSON.parse(m.data).t === 'view') window.__views++; } catch (e) {} }); return es; };
  window.EventSource.prototype = ES.prototype; })();"""


class Phone:
    def __init__(self, browser, name, skew):
        self.ctx = browser.new_context(**browser._dev)
        self.ctx.add_init_script(SKEW_JS % skew)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)
        self.cdp = self.ctx.new_cdp_session(self.page)

    def ev(self, js, arg=None):
        return self.page.evaluate(js, arg)

    def join(self, code):
        self.page.goto("%s/?r=%s" % (HUB, code))
        self.page.fill("#name", self.name)
        self.page.tap("#go")

    def has_field(self):
        return self.ev("() => !!document.querySelector('#view input.input')")

    def field(self):
        return self.ev("""() => { const i = document.querySelector('#view input.input'); if (!i) return null;
          return { value: i.value, mark: i.__mark || 0, focus: document.activeElement === i, s: i.selectionStart, disabled: i.disabled }; }""")

    def sec(self):
        return self.ev("() => { const t = document.getElementById('timer'); return t.hidden ? null : +t.querySelector('.sec').textContent; }")

    def views(self):
        return self.ev("() => window.__views")

    def button(self, rx):
        return self.ev("""(rx) => { const r = new RegExp(rx); const b = Array.from(document.querySelectorAll('#view .btn')).filter(b => !b.disabled && r.test(b.textContent))[0];
          if (!b) return null; const q = b.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }""", rx)

    def tap(self, rx, timeout=8):
        xy = wait(lambda: self.button(rx), timeout)
        if not xy:
            check(False, "phone %s: a button /%s/" % (self.name, rx), self.ev("() => document.querySelector('#view').textContent"))
            return False
        self.page.touchscreen.tap(xy[0], xy[1])
        self.page.wait_for_timeout(150)
        return True

    def say(self, word):
        if not wait(self.has_field):
            check(False, "phone %s: the field" % self.name)
            return False
        self.page.fill("#view input.input", word)
        self.page.locator("#view form .btn.primary").tap()
        return True


def main():
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    sys.exit(summary())


def run(pw):
    browser = pw.chromium.launch()
    browser._dev = pw.devices["Pixel 7"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("localStorage.setItem('tv.knowme.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    tv.goto(("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB))
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    goto_id(tv, "play"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby"), "the lobby")
    G = lambda: tv.evaluate("Km.party.state()")
    code = wait(lambda: G() and G().get("code"))
    phones = [Phone(browser, n, k) for n, k in zip(NAMES, SKEWS)]
    for p in phones:
        p.join(code)
    check(wait(lambda: len(G()["players"]) == 4), "4 phones joined (clocks +30 s, -30 s, +2 s, -2 s)")
    A, B, C, D = phones
    tv.wait_for_timeout(300)
    check(goto_id(tv, "start"), "the TV's «Start»")
    tv.keyboard.press("Enter")
    step = lambda: (G().get("step") or {}).get("k")
    tv_left = lambda: tv.evaluate("() => Km.party.left() / 1000")
    check(wait(lambda: step() == "intro", 6), "the intro")
    tv.evaluate("""() => { const L = Knowme.BANK[LANG].friends.list.filter(q => !q.opts && !q.scale && !q.adult); Km.party.state().E.q = L[0].id; Km.party.changed(); }""")
    check(wait(lambda: step() == "input", 12), "the question starts")
    check(wait(lambda: all(p.has_field() for p in phones)), "every phone has the field (the hero's and the guesses)")
    check(tv.evaluate("() => Km.party.state().E.hero") == tv.evaluate("(n) => Object.values(Km.party.state().players).filter(p => p.name === n)[0].id", NAMES[0]), "Anna is the hero")

    def timers_match(label):
        left = tv_left()
        secs = {p.name: p.sec() for p in phones if p.has_field()}
        check(secs and all(s is not None and left - 1.2 <= s <= left + 1.2 for s in secs.values()), label, (round(left, 1), secs))

    time.sleep(0.6)
    timers_match("every phone's countdown matches the TV's")
    # Ben types slowly while the hero answers and the others answer, change their answer and answer again
    B.page.tap("#view input.input")
    B.ev("() => { document.querySelector('#view input.input').__mark = 7; }")
    v0 = B.views()
    word = T("снеговик", "snowman")
    acts = [lambda: A.say(T("Снеговик", "Snowman")), lambda: C.say(T("снег", "snow")),
            lambda: C.tap(T("Изменить", "Change my answer")), lambda: C.say(T("лёд", "ice")),
            lambda: D.say(T("мороз", "frost"))]
    for i, ch in enumerate(word):
        B.page.keyboard.type(ch, delay=40)
        if i < len(acts):
            acts[i]()
            B.page.wait_for_timeout(250)
            timers_match("after answer %d: the countdowns still match the TV's" % (i + 1))
    check(wait(lambda: tv.evaluate("() => Object.keys(Km.party.mem().me).length + Object.keys(Km.party.mem().guess).length") == 3), "the TV got the three answers")
    f = B.field()
    check(f and f["value"] == word and f["mark"] == 7 and f["focus"] and f["s"] == len(word), "the typing phone: the same field, the whole word, the focus and the caret", f)
    check(B.views() == v0, "the typing phone got no view while the others answered", (v0, B.views()))

    # a pause and a resume
    tv.evaluate("() => Km.party.pause()")
    check(wait(lambda: B.field() and B.field()["disabled"] and B.sec() is None), "a pause locks the field and hides the countdown", (B.field(), B.sec()))
    time.sleep(1.5)
    tv.evaluate("() => Km.party.resume()")
    check(wait(lambda: B.field() and not B.field()["disabled"] and B.field()["value"] == word), "the resume brings the field back with what was typed", B.field())
    time.sleep(0.4)
    timers_match("after the resume the countdowns match the TV's time left")
    # the last second: the field stays open as long as the TV's question, and a guess in it counts
    wait(lambda: tv_left() < 1.6, 40, 0.05)
    check(step() == "input" and B.field() and not B.field()["disabled"], "1.5 s before the TV's end the field is still open", (step(), B.field(), tv_left()))
    B.ev("() => document.querySelector('#view form .btn').click()")
    bid = tv.evaluate("(n) => Object.values(Km.party.state().players).filter(p => p.name === n)[0].id", NAMES[1])
    check(wait(lambda: tv.evaluate("(id) => Km.party.mem().guess[id] || (Km.party.state().step.k === 'reveal' && Km.party.state().step.r.res[id] !== 'skip')", bid), 4), "the last-second guess is in")
    check(wait(lambda: step() == "reveal", 6), "the reveal")
    r = G()["step"]["r"]
    check(r["res"][bid] == "exact" and r["pts"][bid] == 2, "the last-second guess counts in the reveal (and matches)", r["res"])

    # the reveal: the hero's «Accept» and «Next» tapped while the views update
    check(wait(lambda: tv.evaluate("() => { const s = Km.party.state().step; return s && s.k === 'reveal' && (s.done || Date.now() - s.t0 >= s.doneAt); }"), 30), "the reveal is done")
    check(A.tap(T("Засчитать", "Accept")), "the hero accepts a guess")
    cid = tv.evaluate("(n) => Object.values(Km.party.state().players).filter(p => p.name === n)[0].id", NAMES[2])
    did = tv.evaluate("(n) => Object.values(Km.party.state().players).filter(p => p.name === n)[0].id", NAMES[3])
    check(wait(lambda: tv.evaluate("(a) => { const r = Km.party.state().step.r; return r.ok[a[0]] || r.ok[a[1]]; }", [cid, did]), 4), "the accept arrived while every phone's view was updated")
    B.page.wait_for_timeout(900)              # the accept gave every phone a new result screen: hold «Next» on that one
    xy = wait(lambda: B.button(T("Дальше|Итоги", "Next|Results")), 8)
    check(xy, "Ben has «Next»")
    if xy:
        B.cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": xy[0], "y": xy[1]}]})
        t0 = time.time()
        D.tap(T("Дальше|Итоги", "Next|Results"))
        B.page.wait_for_timeout(max(0, int(380 - (time.time() - t0) * 1000)))   # under Chrome's long-press time
        B.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        check(wait(lambda: (G()["step"].get("next") or {}).get(bid) or step() != "reveal"), "a «Next» held while another phone pressed it counts", G()["step"].get("next"))
    browser.close()


if __name__ == "__main__":
    main()
