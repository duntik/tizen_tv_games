#!/usr/bin/env python3
"""«Быки и коровы» / Bulls and Cows: playing together on real phones (the party phone page 1.9.0 with its addendum: no
re-render while a finger is on the screen, deadline-based timers).

Four phones with their clocks off by +30 s, -30 s, +2 s and -2 s.
  A race of two (the others watch and react): while Anna taps her guess in slowly, Ben guesses again and again (each
  guess of his changes Anna's view: his rows at her code) — and:
    · a key held down while Ben's guess lands: the keypad stays the same element until the finger lifts, the tap counts;
    · every tap counts, the code typed stays through the updates, the notepad marks too; her guess is answered.
  A duel with 30 s a guess between the two phones whose clocks are off by ±30 s:
    · the phone's countdown matches the TV's (±1.2 s) at the start of a turn, after the view is sent again, after the
      other player's turn;
    · a pause locks the keypad without a countdown; the resume gives the time left on the TV;
    · the keypad never closes before the TV's turn ends, and a guess sent in the last second counts.

    python3 tests/test_typing.py        (BULLS_HUB=cs / BULLS_HUB=lg: the C# / LG hub)
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="bulls-typing-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша"], ["Anna", "Ben", "Cara", "Dan"])
SKEWS = [30000, -30000, 2000, -2000]
CFG = {"mode": "race", "kind": "digits", "len": {"digits": 4, "words": 5, "colors": 4}, "rep": {"digits": False, "words": True, "colors": True}, "ncol": 6,
       "dict": LANG, "timer": 0, "max": 0, "fair": "equal", "hints": True, "np": 2, "teams": False, "level": "medium", "role": "both", "seats": ["phone", "phone", "phone", "phone"]}
SKEW_JS = """(() => { const skew = %d, RD = Date, now = RD.now.bind(RD);
  function D(...a) { if (!(this instanceof D)) return new RD(now() + skew).toString(); return a.length ? new RD(...a) : new RD(now() + skew); }
  D.prototype = RD.prototype; D.now = () => now() + skew; D.UTC = RD.UTC; D.parse = RD.parse; window.Date = D;
  const ES = window.EventSource;            /* count the views this phone gets */
  window.__views = 0;
  window.EventSource = function (u, o) { const es = new ES(u, o);
    es.addEventListener('message', m => { try { if (JSON.parse(m.data).t === 'view') window.__views++; } catch (e) {} }); return es; };
  window.EventSource.prototype = ES.prototype; })();"""
ST = """() => { const G = Bc.party.state(); if (!G || !G.E) return {}; const E = G.E; return { k: G.step && G.step.k, turn: E.turn, over: E.over, ephase: E.phase,
  rows: E.sides.map(s => s.rows.length), codes: E.locks.map(l => l.code), seats: G.seats.map(s => s.pid) }; }"""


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

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); const m = v && /\\bcv-(set|guess|show)\\b/.exec(v.className); return m ? m[1] : (v && v.querySelector('.opts') ? 'choice' : 'other'); }")

    def typed(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .cv-slot')).map(s => s.getAttribute('data-k') || '').join('')")

    def sec(self):
        return self.ev("() => { const t = document.getElementById('timer'); return t.hidden ? null : +t.querySelector('.sec').textContent; }")

    def views(self):
        return self.ev("() => window.__views")

    def pt(self, sel):
        for _ in range(6):
            try:
                self.page.locator(sel).first.scroll_into_view_if_needed(timeout=2000)
                bx = self.page.locator(sel).first.bounding_box()
                if bx:
                    return (bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)
            except Exception:
                pass
            self.page.wait_for_timeout(200)
        return None

    def touch(self, kind, p=None):
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": p[0], "y": p[1]}] if p else []})

    def key(self, ch, hold=30):
        p = self.pt("#view .cv-kb .btn[data-k='%s']" % ch)
        self.touch("touchStart", p); self.page.wait_for_timeout(hold); self.touch("touchEnd"); self.page.wait_for_timeout(60)

    def type(self, code):
        for ch in code:
            self.key(ch)

    def send(self):
        p = self.pt("#view .cv-go .btn.go")
        self.touch("touchStart", p); self.page.wait_for_timeout(30); self.touch("touchEnd"); self.page.wait_for_timeout(120)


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
    tv_ctx.add_init_script("localStorage.setItem('tv.bulls.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    tv.goto(("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB))
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    goto_id(tv, "play"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby"), "the lobby")
    st = lambda: tv.evaluate(ST)
    code = wait(lambda: tv.evaluate("() => Bc.party.state() && Bc.party.state().code"))
    phones = [Phone(browser, n, k) for n, k in zip(NAMES, SKEWS)]
    for p in phones:
        p.join(code)
        wait(lambda: tv.evaluate("() => Object.keys(Bc.party.state().players).length") >= phones.index(p) + 1, 8)
    check(wait(lambda: len(tv.evaluate("() => Bc.party.state().players")) == 4), "4 phones joined (clocks +30 s, -30 s, +2 s, -2 s)")
    A, B, C, D = phones
    pids = wait(lambda: tv.evaluate("() => { const s = Bc.party.state().seats; return s[0].pid && s[1].pid ? [s[0].pid, s[1].pid] : null; }"))
    nm = lambda pid: tv.evaluate("(i) => Bc.party.state().players[i].name", pid)
    check(nm(pids[0]) == NAMES[0] and nm(pids[1]) == NAMES[1], "Anna and Ben play, Cara and Dan watch")
    tv.wait_for_timeout(300)
    check(goto_id(tv, "start"), "the TV's «Start»")
    tv.keyboard.press("Enter")
    check(A.kind() == "set" or wait(lambda: A.kind() == "set" and B.kind() == "set", 8), "a race: both set their codes")
    A.type("1234"); A.send()
    B.type("5678"); B.send()
    check(wait(lambda: st().get("ephase") == "play" and st()["codes"] == ["1234", "5678"], 8), "the codes are set")
    check(wait(lambda: A.kind() == "guess" and B.kind() == "guess", 8), "both guess at once")
    # Anna marks her notepad and taps in slowly while Ben guesses again and again
    A.page.locator("#view .cv-pad .btn[data-k='9']").scroll_into_view_if_needed(); A.page.locator("#view .cv-pad .btn[data-k='9']").tap(); A.page.wait_for_timeout(80)
    A.ev("() => { document.querySelector('#view').scrollTop = 0; }")
    v0 = A.views()
    target = "5679"
    bg = ["0123", "4567", "8901", "2345"]
    for i, ch in enumerate(target):
        if i == 1:
            # a key held while Ben's guess lands
            p = A.pt("#view .cv-kb .btn[data-k='%s']" % ch)
            A.ev("() => { window.__kb = document.querySelector('#view .cv-kb'); }")
            A.touch("touchStart", p)
            B.type(bg[i]); B.send()
            wait(lambda: st()["rows"][1] == i + 1, 4)
            A.page.wait_for_timeout(350)
            same = A.ev("() => window.__kb === document.querySelector('#view .cv-kb')")
            A.touch("touchEnd"); A.page.wait_for_timeout(500)
            check(same, "a key held while Ben's guess lands: Anna's keypad stays the same element until the finger lifts")
            check(A.typed() == target[:2], "… the tap counts (%s)" % A.typed(), A.typed())
        else:
            A.key(ch, 60)
            B.type(bg[i]); B.send()
            wait(lambda: st()["rows"][1] == i + 1, 4)
            A.page.wait_for_timeout(250)
    check(A.views() > v0, "Anna's view was sent again with each of Ben's guesses (%d times)" % (A.views() - v0))
    check(A.typed() == target, "every tap counted, the code typed stays through the updates (%s)" % A.typed(), A.typed())
    check("m-x" in A.ev("() => document.querySelector('#view .cv-pad .btn[data-k=\"9\"]').className"), "the notepad mark stays too")
    A.send()
    check(wait(lambda: st()["rows"][0] == 1), "Anna's guess is answered")
    r = tv.evaluate("() => Bc.party.state().E.sides[0].rows[0]")
    check(r["g"] == target and [r["b"], r["c"]] == [3, 0], "5679 at 5678: 3 bulls, no cows", r)
    tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.mode = 'duel'; Bc.cfg.timer = 30; Bc.saveCfg(); Bc.party.changed(); }")

    # ---------------------------------------------------------------- a duel with 30 s a guess, clocks off by ±30 s
    tv.wait_for_timeout(400)
    tv.evaluate("() => Bc.party.start()")
    check(wait(lambda: A.kind() == "set" and B.kind() == "set", 8), "a duel with 30 s a guess")
    A.type("1234"); A.send(); B.type("5678"); B.send()
    check(wait(lambda: st().get("ephase") == "play"), "the codes are set")
    tv_left = lambda: tv.evaluate("() => Bc.party.timeLeft() / 1000")

    def timers_match(p, label):
        left = tv_left()
        s = p.sec()
        check(s is not None and left - 1.2 <= s <= left + 1.2, label, (round(left, 1), s))
    check(wait(lambda: A.kind() == "guess", 8), "Anna's turn")
    time.sleep(0.6)
    timers_match(A, "Anna's countdown (her clock +30 s) matches the TV's")
    tv.evaluate("() => { const G = Bc.party.state(); G.flash = {0: {n: 5, text: 'note'}}; Bc.party.changed(); }")
    time.sleep(1.2)
    timers_match(A, "… after the view is sent again (same id) too")
    A.type("9012"); A.send()
    check(wait(lambda: B.kind() == "guess", 6), "Ben's turn")
    time.sleep(0.5)
    timers_match(B, "Ben's countdown (his clock -30 s) matches the TV's")
    # a pause and a resume
    tv.evaluate("() => Bc.party.pause()")
    check(wait(lambda: B.sec() is None and B.ev("() => !!document.querySelector('#view .cv-kb .btn.is-off')")), "a pause locks the keypad and hides the countdown")
    B.type("3")
    check(B.typed() == "", "… a key does nothing while paused")
    time.sleep(1.5)
    tv.evaluate("() => Bc.party.resume()")
    check(wait(lambda: B.sec() is not None and B.kind() == "guess" and not B.ev("() => !!document.querySelector('#view .cv-kb .btn.is-off')"), 4), "the resume unlocks the keypad")
    time.sleep(0.4)
    timers_match(B, "after the resume the countdown is the TV's time left")
    # the last second: the keypad stays open as long as the TV's turn, and a guess in it counts
    B.type("345")
    wait(lambda: tv_left() < 1.6, 40, 0.05)
    check(st()["rows"] == [1, 0] and B.kind() == "guess" and not B.ev("() => !!document.querySelector('#view .cv-kb .btn.is-off')"), "1.5 s before the TV's end the keypad is still open", (st(), tv_left()))
    B.key("6")
    B.ev("() => document.querySelector('#view .cv-go .btn.go').click()")
    check(wait(lambda: st()["rows"][1] == 1 and not tv.evaluate("() => !!Bc.party.state().E.sides[1].rows[0].skip"), 4), "the last-second guess counts (not a skipped turn)", tv.evaluate("() => Bc.party.state().E.sides[1].rows"))
    browser.close()


if __name__ == "__main__":
    main()
