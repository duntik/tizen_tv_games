#!/usr/bin/env python3
"""Several phones at once: typing, taps and timers while the TV keeps updating the views (party 1.9.0).

Run:  python3 tests/typing_test.py      (own hub on port 8799; PARTY_TEST_PORT=… to change;
      PARTY_SERVER_CMD="dotnet …/HubTest.dll {port} party {state}" runs it against the C# hub,
      PARTY_SERVER_CMD="node lg/service/main.js --port {port} --res party --state {state}" against the LG hub)

Four phones with their clocks off by +30 s, -30 s, +2 s and -2 s. Covers:
[1] a phone typing slowly (real key events, then a Cyrillic IME composition) while the TV re-sends the same view
    with a changed text to everybody, re-sends it unchanged, and another phone submits: the field is the same element,
    keeps its value, caret, focus and composition, the button is the same element, the answer arrives whole;
[2] a tap held on a button while the TV updates that view in place still counts; a tap held while the TV moves on
    to a new screen does not reach the new screen;
[3] an identical re-send does not rebuild the screen; a new screen with the same question keeps what was typed,
    a new question starts empty;
[4] timers with skewed phone clocks: every phone shows the hub's countdown (±1 s), an in-place update does not
    restart or shorten it, an answer sent just before the end is accepted, the field closes at the end.
"""
import json, os, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8799)
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-typing-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36")
PHONES = [("Аня", 30000), ("Борис", -30000), ("Вика", 2000), ("Гоша", -2000)]
SKEW_JS = """(() => { const skew = %d, RD = Date, now = RD.now.bind(RD);
  function D(...a) { if (!(this instanceof D)) return new RD(now() + skew).toString(); return a.length ? new RD(...a) : new RD(now() + skew); }
  D.prototype = RD.prototype; D.now = () => now() + skew; D.UTC = RD.UTC; D.parse = RD.parse; window.Date = D; })();"""


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def start_server():
    alt = os.environ.get("PARTY_SERVER_CMD")
    if alt:
        cmd = alt.replace("{port}", str(PORT)).replace("{state}", STATE).split()
    else:
        cmd = [sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
               "--state", STATE, "--no-packs"]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            break
        except Exception:
            time.sleep(0.1)
    return p


def wait(fn, timeout=6.0, step=0.05):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    try:
        return fn()
    except Exception:
        return None


def watch(page, name):
    def on_console(m):
        if m.type == "error" and "Failed to load resource" not in m.text:
            console_errors.append((name, m.text))
    page.on("console", on_console)
    page.on("pageerror", lambda e: console_errors.append((name, "PAGEERROR " + str(e))))


class Phone:
    def __init__(self, browser, name, skew):
        self.ctx = browser.new_context(**IPHONE)
        self.ctx.add_init_script(SKEW_JS % skew)
        self.name, self.skew = name, skew
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)
        self.cdp = self.ctx.new_cdp_session(self.page)

    def ev(self, js, arg=None):
        return self.page.evaluate(js, arg)

    def sec(self):
        """the number the phone's timer shows, or None"""
        return self.ev("() => { const t = document.getElementById('timer'); return t.hidden ? null : +t.querySelector('.sec').textContent; }")

    def center(self, selector, text=None):
        return self.ev("""([sel, text]) => { const l = Array.from(document.querySelectorAll(sel)).filter(b => !text || b.textContent.indexOf(text) >= 0);
          if (!l.length) return null; const r = l[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }""", [selector, text])

    def touch_start(self, xy):
        self.cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": xy[0], "y": xy[1]}]})

    def touch_end(self):
        self.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    def field(self):
        return self.ev("""() => { const i = document.querySelector('#view input.input'); if (!i) return null;
          return { value: i.value, mark: i.__mark || 0, btn: (document.querySelector('#view form .btn') || {}).__mark || 0,
                   focus: document.activeElement === i, s: i.selectionStart, e: i.selectionEnd, disabled: i.disabled,
                   ends: window.__compEnds || 0 }; }""")

    def mark(self):
        self.ev("""() => { const i = document.querySelector('#view input.input'); i.__mark = 7; document.querySelector('#view form .btn').__mark = 7;
          if (!window.__compWatch) { window.__compWatch = 1; document.addEventListener('compositionend', () => { window.__compEnds = (window.__compEnds || 0) + 1; }, true); } }""")


def main():
    srv = start_server()
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        srv.terminate()
    for n, t in console_errors:
        print("  console error [%s]: %s" % (n, t))
    check(not console_errors, "no console errors", console_errors[:3])
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    sys.exit(1 if bad else 0)


def run(pw):
    browser = pw.chromium.launch()
    tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
    watch(tv, "tv")
    tv.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=typing")
    code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
    check(code, "room created", code)
    phones = []
    for n, skew in PHONES:
        p = Phone(browser, n, skew)
        p.page.goto("%s/?r=%s" % (HUB, code))
        p.page.fill("#name", n)
        p.page.tap("#go")
        phones.append(p)
    check(wait(lambda: tv.evaluate("H.joins.length") == 4), "4 phones joined")
    A, B, C, D = phones
    ids = {p.name: tv.evaluate("byName(%s)" % json.dumps(p.name)) for p in phones}

    def send(view, to=None):
        tv.evaluate("([to, v]) => H.room.send(to || H.room.players().map(p => p.id), v)", [to, view])

    def events(name=None, view_id=None):
        return tv.evaluate("([n, v]) => H.events.filter(e => (!n || e.name === n) && (!v || e.view_id === v))", [name, view_id])

    # ------------------------------------------------------------------------------------------------ [1]
    print("\n[1] typing while the view is updated in place and another phone answers")
    W1 = {"type": "text", "id": "w1", "title": "Одно слово", "text": "Ответили: 0 из 4", "max": 40, "placeholder": "Слово"}
    send(W1)
    check(wait(lambda: all(p.field() for p in phones)), "every phone has the field")
    A.page.tap("#view input.input")
    A.mark()
    A.page.keyboard.type("ко", delay=60)
    for k in range(1, 4):                                 # the TV keeps changing the view while A types
        send(dict(W1, text="Ответили: %d из 4" % k))
        A.page.keyboard.type("т"[: (1 if k == 1 else 0)], delay=60)
        send(dict(W1, text="Ответили: %d из 4" % k))      # ... and re-sends it unchanged
        A.page.wait_for_timeout(120)
    check(wait(lambda: "Ответили: 3 из 4" in A.ev("() => document.querySelector('#view .prompt').textContent")), "the update is shown on the typing phone")
    f = A.field()
    check(f and f["value"] == "кот", "the typed text survives the updates", f)
    check(f and f["mark"] == 7 and f["btn"] == 7, "the field and its button are the same elements (not rebuilt)", f)
    check(f and f["focus"] and f["s"] == 3 == f["e"], "focus and caret stay", f)
    A.ev("() => document.querySelector('#view input.input').setSelectionRange(1, 1)")
    send(dict(W1, text="Ответили: 3 из 4 · ещё немного"))
    A.page.wait_for_timeout(250)
    f = A.field()
    check(f and f["s"] == 1 and f["e"] == 1 and f["focus"], "a caret in the middle of the word stays where it was", f)
    A.ev("() => { const i = document.querySelector('#view input.input'); i.setSelectionRange(3, 3); }")
    # a Cyrillic IME composition (as Gboard sends it) with updates in the middle of it
    A.cdp.send("Input.imeSetComposition", {"text": "ло", "selectionStart": 2, "selectionEnd": 2})
    B.page.fill("#view input.input", "дом")
    B.page.locator("#view form .btn.primary").tap()
    check(wait(lambda: events("Борис", "w1")), "the other phone's answer reaches the TV")
    send(dict(W1, text="Ответили: 1 из 4"))
    A.page.wait_for_timeout(250)
    f = A.field()
    check(f and f["value"] == "котло" and f["ends"] == 0 and f["mark"] == 7, "an IME composition is not broken by updates", f)
    A.cdp.send("Input.imeSetComposition", {"text": "лодка", "selectionStart": 5, "selectionEnd": 5})
    send(dict(W1, text="Ответили: 2 из 4"))
    A.cdp.send("Input.insertText", {"text": "лодка"})
    A.page.wait_for_timeout(150)
    f = A.field()
    check(f and f["value"] == "котлодка" and f["mark"] == 7 and f["focus"], "the composition commits into the same field", f)
    A.page.keyboard.press("Enter")
    check(wait(lambda: any(e["value"] == "котлодка" for e in events("Аня", "w1"))), "the whole word arrives", events("Аня", "w1"))
    check(len(events("Аня")) == 1 and len(events("Борис")) == 1, "one event per phone", events())
    check(wait(lambda: B.ev("() => !document.querySelector('#view input.input') && document.querySelector('#view .quote').textContent") == "дом"), "the phone that answered shows its answer")

    # many answers (repeat + clear): typing goes on while the chips and the view change
    M = {"type": "text", "id": "m1", "title": "Угадывай", "text": "Попыток: 0", "repeat": True, "clear": True, "max": 30}
    send(M, [ids["Вика"]])
    check(wait(lambda: C.field()), "a repeat+clear field")
    C.page.tap("#view input.input"); C.mark()
    C.page.keyboard.type("кит", delay=40); C.page.keyboard.press("Enter")
    C.page.keyboard.type("ко", delay=40)
    send(dict(M, text="Попыток: 1"), [ids["Вика"]])
    C.page.keyboard.type("т", delay=40)
    C.page.wait_for_timeout(200)
    f = C.field()
    check(f and f["value"] == "кот" and f["mark"] == 7 and f["focus"], "repeat+clear: the field keeps what is typed across an update", f)
    C.page.keyboard.press("Enter")
    check(wait(lambda: [e["value"] for e in events("Вика", "m1")] == ["кит", "кот"]), "both guesses arrive", events("Вика", "m1"))
    check(wait(lambda: C.ev("() => Array.from(document.querySelectorAll('#view .sent span')).map(s => s.textContent).join(',')") == "кот,кит"), "the chips show both guesses")

    # ------------------------------------------------------------------------------------------------ [2]
    print("\n[2] taps held while the view changes")
    V = {"type": "choice", "id": "c1", "title": "Считать одинаковыми?", "text": "За: 0 из 3", "repeat": True,
         "options": [{"id": "yes", "text": "Да", "color": "green"}, {"id": "no", "text": "Нет", "color": "red"}]}
    send(V)
    check(wait(lambda: all(p.center("#view .opts .btn", "Да") for p in phones)), "every phone has the vote")
    xy = A.center("#view .opts .btn", "Да")
    A.touch_start(xy)
    send(dict(V, text="За: 1 из 3"))                    # somebody else voted: the view changes under the finger
    A.page.wait_for_timeout(250)
    A.touch_end()
    check(wait(lambda: any(e["value"] == "yes" for e in events("Аня", "c1"))), "a tap held across an in-place update counts", events("Аня"))
    check(wait(lambda: "За: 1 из 3" in A.ev("() => document.querySelector('#view').textContent")), "... and the phone then shows the update")
    # the same with a mouse-less quick tap right as the update lands
    for k in range(3):
        xy = D.center("#view .opts .btn", "Нет")
        D.touch_start(xy)
        send(dict(V, text="За: %d из 3" % (k + 2)))
        D.page.wait_for_timeout(60)
        D.touch_end()
        D.page.wait_for_timeout(250)
    check(wait(lambda: len([e for e in events("Гоша", "c1") if e["value"] == "no"]) == 3), "three quick taps during updates: three events", events("Гоша"))
    xy = B.center("#view .opts .btn", "Нет")
    B.touch_start(xy)
    send({"type": "choice", "id": "c2", "title": "Новый вопрос", "text": "Что выберешь?", "options": [{"id": "yes", "text": "Да"}, {"id": "no", "text": "Нет"}]}, [ids["Борис"]])
    B.page.wait_for_timeout(300)
    B.touch_end()
    B.page.wait_for_timeout(400)
    check(not events("Борис", "c2") and not [e for e in events("Борис", "c1") if e["value"] == "no"], "a tap held while the screen changed does not answer the new screen", events("Борис"))
    check(wait(lambda: "Новый вопрос" in B.ev("() => document.querySelector('#view').textContent")), "... and the new screen is shown after the finger lifts")
    B.page.locator("#view .opts .btn", has_text="Да").tap()
    check(wait(lambda: events("Борис", "c2")), "a tap on the new screen works")

    # ------------------------------------------------------------------------------------------------ [3]
    print("\n[3] identical re-sends, the same question under a new id")
    send(V, [ids["Вика"]])
    wait(lambda: "За: 0 из 3" in C.ev("() => document.querySelector('#view').textContent"))
    C.page.wait_for_timeout(200)
    C.ev("() => { document.querySelector('#view .opts .btn').__mark = 9; }")
    for _ in range(3):
        send(V, [ids["Вика"]])
    C.page.wait_for_timeout(300)
    check(C.ev("() => (document.querySelector('#view .opts .btn') || {}).__mark") == 9, "an identical re-send does not rebuild the screen")
    W2 = {"type": "text", "id": "w2", "title": "Ещё слово", "text": "Про зиму", "max": 40}
    send(W2, [ids["Вика"]])
    wait(lambda: C.field())
    C.page.tap("#view input.input")
    C.page.keyboard.type("снег", delay=30)
    send(dict(W2, id="w3"), [ids["Вика"]])              # the TV re-asks the same question under a new id
    check(wait(lambda: C.ev("() => window.__v = (document.querySelector('#view input.input') || {}).value") == "снег"), "the same question under a new id keeps what was typed", C.field())
    send(dict(W2, id="w4", text="Про лето"), [ids["Вика"]])
    check(wait(lambda: (C.field() or {}).get("value") == "" and "Про лето" in C.ev("() => document.querySelector('#view').textContent")), "a new question starts empty", C.field())

    # ------------------------------------------------------------------------------------------------ [4]
    print("\n[4] timers with skewed phone clocks")
    T1 = {"type": "text", "id": "t1", "title": "Время", "text": "Ответили: 0", "max": 40, "timer": {"seconds": 20}}
    t0 = time.time()
    send(T1)
    check(wait(lambda: all(p.sec() is not None for p in phones)), "every phone shows the timer")
    time.sleep(1.0)
    left = 20 - (time.time() - t0)
    secs = {p.name: p.sec() for p in phones}
    check(all(s is not None and abs(s - left) <= 1.5 for s in secs.values()), "phone clocks ±30 s / ±2 s off: every phone shows the hub's countdown", (round(left, 1), secs))
    for k in range(3):                                   # in-place updates (someone answered) and identical re-sends
        time.sleep(0.8)
        send(dict(T1, text="Ответили: %d" % (k + 1)))
        send(dict(T1, text="Ответили: %d" % (k + 1)))
    time.sleep(0.5)
    left = 20 - (time.time() - t0)
    secs = {p.name: p.sec() for p in phones}
    check(all(s is not None and abs(s - left) <= 1.5 for s in secs.values()), "updates do not restart or shorten the countdown", (round(left, 1), secs))
    T2 = {"type": "text", "id": "t2", "title": "Быстро", "text": "3 секунды", "max": 40, "timer": {"seconds": 3}}
    t0 = time.time()
    send(T2)
    wait(lambda: all(p.field() and not p.field()["disabled"] for p in phones))
    for p in (A, B):
        p.page.fill("#view input.input", "успел" + p.name)
    while time.time() - t0 < 2.6:
        time.sleep(0.05)
    A.page.keyboard.press("Enter") if False else A.ev("() => document.querySelector('#view form .btn').click()")
    B.ev("() => document.querySelector('#view form .btn').click()")
    check(wait(lambda: events("Аня", "t2") and events("Борис", "t2")), "answers sent at 2.6 of 3 s are accepted (phones +30 s and -30 s)", events(None, "t2"))
    check(wait(lambda: C.field() and C.field()["disabled"] and D.field()["disabled"], 4), "the field closes when the time is up")
    el = time.time() - t0
    check(el >= 2.8, "... not before the hub's time is up", round(el, 2))
    browser.close()


if __name__ == "__main__":
    main()
