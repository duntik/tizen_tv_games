#!/usr/bin/env python3
"""«Быки и коровы» / Bulls and Cows end to end: a real hub on 127.0.0.1:8919 (en) / 8920 (ru) with a temporary state
(BULLS_HUB=cs runs the C# hub of the .tpk shell instead, BULLS_HUB=lg the LG service hub), the TV page over HTTP as in
the shell, emulated phones (iPhone 13, touch) and, for the teams, phones over the hub's API.

  Game 1 · a duel, phone against phone, a spectator, a host on a phone, 60 s a guess
    lobby: QR, three phones, the third watches by itself, a phone becomes the host, changes a rule and starts · the
    codes are set on the phones (refused on the phone before anything is sent: a repeat, too short; «Random» from the
    TV) and never shown on the TV · a guess: the TV answers with bulls and cows, the phones' histories · the turn's
    view sent again keeps the seconds of its first send · a key held while the view is sent again: the tap still
    counts, the typed code stays · the notepad (marks kept across views and a reload) · the hint «codes that still
    fit» · «Show» the player's own code · a spectator's reaction · a phone reload and a TV restart mid-game · the fair
    ending: the first cracks it, the second has its last turn · every code at the end, a rematch from the phones
  Game 2 · a race of words: a word not in the list is refused by the TV (the same view, the letters kept), both
    phones guess at their own pace, fewest guesses wins
  Game 3 · teams of two (four phones over the hub's API): one code per team, teammates take turns
  Game 4 · a phone against the hard computer: the computer sets its code at once and answers with valid guesses

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "tools"))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="bulls-hub-")
NAMES = T(["Аня", "Борис", "Вика"], ["Anna", "Ben", "Cara"])
CFG = {"mode": "duel", "kind": "digits", "len": {"digits": 4, "words": 5, "colors": 4}, "rep": {"digits": False, "words": True, "colors": True}, "ncol": 6,
       "dict": LANG, "timer": 0, "max": 0, "fair": "equal", "hints": True, "np": 2, "teams": False, "level": "medium", "role": "both", "seats": ["phone", "phone", "phone", "phone"]}
BIGGEST = [0, ""]
ST = """() => { const G = Bc.party.state(); if (!G || !G.E) return {}; const E = G.E; return { k: G.step && G.step.k, turn: E.turn, over: E.over, phase: G.phase, ephase: E.phase,
  rows: E.sides.map(s => s.rows.length), winner: E.winner, codes: E.locks.map(l => l.code), seats: G.seats.map(s => s.pid), mode: E.mode }; }"""
BTN = "#view .opts .btn, #view .cv-acts .btn, #view .cv-go .btn, #view .nextbox .btn, #view .hostbox .btn, #view .actions .btn"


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
    check(0 < BIGGEST[0] < 16 * 1024, "every message from the TV to the hub fits the hubs' 16 KB view limit", "%d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    print("    biggest message from the TV: %d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    sys.exit(summary())


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
    page.on("request", on_request)


class Phone:
    def __init__(self, browser, device, name):
        self.ctx = browser.new_context(**device)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)
        self.cdp = self.ctx.new_cdp_session(self.page)

    def join(self, code):
        self.page.goto("%s/?r=%s" % (HUB, code))
        self.page.fill("#name", self.name)
        self.page.tap("#go")

    def reopen(self, code):
        self.page.close()
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + self.name)
        self.cdp = self.ctx.new_cdp_session(self.page)
        self.page.goto("%s/?r=%s" % (HUB, code))

    def ev(self, js, arg=None):
        return self.page.evaluate(js, arg)

    def kind(self):
        return self.ev("""() => { const v = document.querySelector('#view'); if (!v) return '';
          const m = /\\bcv-(set|guess|show)\\b/.exec(v.className); if (m) return m[1];
          if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }""")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .kicker') || document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def err(self):
        return self.ev("() => { const e = document.querySelector('#view .cv-err'); return e && !e.hidden ? e.textContent : ''; }")

    def typed(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .cv-slot')).map(s => s.getAttribute('data-k') || '').join('')")

    def buttons(self):
        return self.ev("() => Array.from(document.querySelectorAll('%s')).filter(b => !b.disabled).map(b => b.textContent)" % BTN)

    def wait_kind(self, k, timeout=8):
        return wait(lambda: self.kind() == k, timeout)

    def tap(self, pattern, timeout=8):
        rx = re.compile(pattern)
        if not wait(lambda: any(rx.search(b) for b in self.buttons()), timeout):
            check(False, "phone %s: a button /%s/ is there" % (self.name, pattern), self.buttons())
            return False
        for attempt in range(4):
            try:
                self.page.locator(", ".join(s + ":not(:disabled)" for s in BTN.split(", "))).filter(has_text=rx).first.tap(timeout=3000)
                self.page.wait_for_timeout(150)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping /%s/" % (self.name, pattern))
        return False

    def center(self, sel):
        bx = self.page.locator(sel).first.bounding_box()
        return (bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)

    def touch(self, kind, pt=None):
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": pt[0], "y": pt[1]}] if pt else []})

    def key(self, ch, pause=70):
        """a tap on a key of the keypad (touch start + end at its centre)"""
        sel = "#view .cv-kb .btn[data-k='%s']" % ch
        for attempt in range(6):      # a new view may land between finding the key and touching it
            try:
                self.page.locator(sel).first.scroll_into_view_if_needed(timeout=2000)
                p = self.center(sel)
                break
            except Exception:
                self.page.wait_for_timeout(250)
        self.touch("touchStart", p); self.page.wait_for_timeout(30); self.touch("touchEnd"); self.page.wait_for_timeout(pause)

    def type(self, code):
        for ch in code:
            self.key(ch)

    def clear(self):
        for _ in range(8):
            if not self.typed():
                break
            self.page.locator("#view .cv-go .btn.del").tap(); self.page.wait_for_timeout(40)

    def go(self):
        self.page.locator("#view .cv-go .btn.go").tap(); self.page.wait_for_timeout(200)


def run(pw):
    b = pw.chromium.launch()
    dev = pw.devices["iPhone 13"]
    base = serve_static(os.path.join(ROOT, "src"))
    tvc = b.new_context(viewport={"width": 1920, "height": 1080})
    tvc.add_init_script("localStorage.setItem('tv.bulls.cfg', %s)" % json.dumps(json.dumps(CFG)))
    tv = tvc.new_page()
    watch(tv, "tv")
    measure(tv)
    url = "%s/index.html?%shub=%s" % (base, LANGQ, HUB)
    tv.goto(url)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    st = lambda: tv.evaluate(ST)
    cur = lambda pid: tv.evaluate("(p) => (Bc.party.cur()[p] || {}).id", pid)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "lobby"), "the lobby")
    code = wait(lambda: tv.evaluate("() => Bc.party.state() && Bc.party.state().code"), 10)
    check(code and wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bc-qr svg')"), 5), "a room with a QR code", code)
    ph = [Phone(b, dev, n) for n in NAMES]
    for p in ph:
        p.join(code)
        wait(lambda: tv.evaluate("() => Object.keys(Bc.party.state().players).length") >= ph.index(p) + 1, 8)
    check(wait(lambda: tv.evaluate("() => Bc.party.state().seats.slice(0, 2).every(s => s.pid)"), 8), "the first two phones take seats 1 and 2")
    check(wait(lambda: ph[2].kind() == "choice", 8) and re.search(T("зритель", "spectator"), ph[2].kicker()), "the third phone watches", ph[2].kicker())
    shot(tv, "p01-lobby")
    pid = tv.evaluate("() => Bc.party.state().seats.slice(0, 2).map(s => s.pid)")
    names = [tv.evaluate("(i) => Bc.party.state().players[i].name", x) for x in pid]
    P1 = [p for p in ph if p.name == names[0]][0]
    P2 = [p for p in ph if p.name == names[1]][0]
    SP = [p for p in ph if p not in (P1, P2)][0]
    # the host: player 1 takes the role from the phone, changes the timer and starts
    P1.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Bc.party.role().id()") == pid[0]) and wait(lambda: P1.kicker() == T("Ты ведущий", "You are the host"), 8), "a phone becomes the host", P1.kicker())
    P1.tap(T("Время на ход", "Time per guess"))
    P1.tap(T("Время на ход", "Time per guess"))
    check(wait(lambda: tv.evaluate("() => Bc.cfg.timer") == 60), "the host changes the timer from the phone (60 s)")
    shot(P1.page, "p02-phone-host")
    P1.tap(T("Начать игру", "Start game"))
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game" and st().get("ephase") == "set", 8), "the host starts the game: the codes first")
    check(P1.wait_kind("set") and P2.wait_kind("set"), "both phones: «set your code» with the keypad")
    check(P1.ev("() => document.querySelectorAll('#view .cv-kb .btn').length") == 10 and P1.ev("() => document.querySelectorAll('#view .cv-slot').length") == 4, "ten digit keys, four slots")
    cw = P1.ev("() => document.querySelector('#view .cv-kb .btn').getBoundingClientRect().height")
    check(cw >= 50 and P1.ev("() => document.querySelector('#view .cv-kb').getBoundingClientRect().right <= 392"), "the keypad fits a 390 px phone (keys %d px tall)" % cw)
    P1.type("11")
    check(re.search(T("повторяться", "repeat"), P1.err()) and P1.typed() == "1", "a repeated digit: refused on the phone with the reason", (P1.err(), P1.typed()))
    P1.type("47")
    P1.go()
    check(re.search(T("Нужно", "It takes"), P1.err()) and st()["codes"][0] == "", "too short: refused on the phone, nothing sent", P1.err())
    P1.type("9")
    check(P1.typed() == "1479", "the code typed: 1479", P1.typed())
    shot(P1.page, "p03-phone-set")
    P1.go()
    check(wait(lambda: st()["codes"][0] == "1479"), "«Set»: the TV keeps player 1's code")
    check(P1.wait_kind("show") and re.search(T("Ждём", "Waiting"), P1.body()), "player 1 waits for the other code")
    P1.tap(T("Изменить код", "Change the code"))
    check(P1.wait_kind("set") and st()["codes"][0] == "", "«Change the code» while the other sets: the keypad again")
    P1.type("1479"); P1.go()
    check(wait(lambda: st()["codes"][0] == "1479") and P1.wait_kind("show"), "… set again")
    P2.tap(T("Случайный", "Random"))
    check(wait(lambda: len(P2.typed()) == 4, 5), "«Random»: the TV fills in a code (%s)" % P2.typed())
    c2 = P2.typed()
    P2.go()
    check(wait(lambda: st().get("ephase") == "play" and st()["codes"][1] == c2), "both codes set: the game starts")
    txt = tv.evaluate("() => TV.current().root.textContent")
    check("1479" not in txt and c2 not in txt and tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-tumblers .bc-sym')).every(t => t.textContent === '?')"), "neither code is on the TV: locked tumblers")
    check(P1.wait_kind("guess") and P2.wait_kind("show"), "player 1's phone: the guess; player 2's: the history")
    t0 = tv.evaluate("(p) => (Bc.party.cur()[p] || {}).timer", pid[0])
    check(t0 and t0.get("seconds") == 60, "the turn's countdown: 60 s from its first send", t0)
    shot(P1.page, "p04-phone-guess")
    g1 = "".join([c for c in "0123456789" if c not in c2][:2] + [c for c in c2][:2])
    if len(set(g1)) < 4:
        g1 = "5086"
    P1.type(g1); P1.go()
    check(wait(lambda: st()["rows"] == [1, 0]), "a guess (%s): the TV counts it" % g1)
    r = tv.evaluate("() => Bc.party.state().E.sides[0].rows[0]")
    exp = tv.evaluate("(a) => Bulls.score(a[0], a[1])", [g1, c2])
    check([r["b"], r["c"]] == exp, "bulls and cows as the rules say: %d, %d" % tuple(exp), r)
    check(P2.wait_kind("guess") and P1.wait_kind("show"), "player 2's turn")
    check(wait(lambda: P1.ev("() => document.querySelectorAll('#view .cv-hist .cv-row').length") == 1) and P1.ev("() => document.querySelector('#view .cv-hist .cv-bc .bb').textContent") == str(exp[0]),
          "player 1's history: the guess with its bulls and cows")
    check(wait(lambda: P2.ev("() => document.querySelectorAll('#view .cv-mine .cv-row').length") == 1), "player 2 sees the guess at their code")
    check(wait(lambda: re.search(T("Подходит кодов: ", "Codes that still fit: ") + r"\d+", P1.body()), 6), "the hint: «codes that still fit» on the phone", (P1.body()[-200:], tv.evaluate("() => Bc.party.left(0)")))
    # the same view sent again (a note from the TV) keeps the seconds of its first send
    tid2 = cur(pid[1])
    tv.wait_for_timeout(2100)
    tv.evaluate("() => { const G = Bc.party.state(); G.flash = G.flash || {}; G.flash[1] = {n: 91, text: '%s'}; Bc.party.changed(); }" % T("Проверка связи", "Just a note"))
    check(wait(lambda: P2.err() == T("Проверка связи", "Just a note"), 4) and cur(pid[1]) == tid2, "the view sent again (same id) shows the TV's note")
    t2 = tv.evaluate("(p) => (Bc.party.cur()[p] || {}).timer", pid[1])
    check(t2 and t2.get("seconds") == 60, "… and keeps the seconds of its first send", t2)
    sec = P2.ev("() => +document.querySelector('#timer .sec').textContent")
    tvs = tv.evaluate("() => Bc.party.timeLeft() / 1000")
    check(sec < 59 and abs(sec - tvs) <= 1.5, "the phone's countdown goes on from the first send and keeps to the TV's (%d s left, the TV %.1f s)" % (sec, tvs))
    # a key held while the view is sent again: the tap still counts, what was typed stays
    P2.type("0")
    P2.page.locator("#view .cv-kb .btn[data-k='5']").scroll_into_view_if_needed()
    kp = P2.center("#view .cv-kb .btn[data-k='5']")
    P2.ev("() => { window.__kb = document.querySelector('#view .cv-kb'); }")
    P2.touch("touchStart", kp)
    tv.evaluate("() => { const G = Bc.party.state(); G.flash[1] = {n: 92, text: '%s'}; Bc.party.changed(); }" % T("Ещё раз", "Once more"))
    P2.page.wait_for_timeout(300)
    same = P2.ev("() => window.__kb === document.querySelector('#view .cv-kb')")
    P2.touch("touchEnd"); P2.page.wait_for_timeout(600)
    check(same, "while a finger is on a key, the new view waits: the keypad is the same element")
    check(P2.typed() == "05" and wait(lambda: P2.err() == T("Ещё раз", "Once more"), 3), "… the tap counts (05), then the view shows what came — the typed code kept", (P2.typed(), P2.err()))
    # the notepad: marks cycle, are kept across views and a reload
    P2.page.locator("#view .cv-pad .btn[data-k='7']").scroll_into_view_if_needed()
    for _ in range(3):
        P2.page.locator("#view .cv-pad .btn[data-k='7']").tap(); P2.page.wait_for_timeout(60)
    P2.page.locator("#view .cv-pad .btn[data-k='3']").tap(); P2.page.wait_for_timeout(60)
    marks = P2.ev("() => [document.querySelector('#view .cv-pad .btn[data-k=\"7\"]').className, (document.querySelector('#view .cv-pad .btn[data-k=\"7\"] i') || {}).textContent, document.querySelector('#view .cv-pad .btn[data-k=\"3\"]').className, document.querySelector('#view .cv-kb .btn[data-k=\"3\"]').className]")
    check("m-p" in marks[0] and marks[1] == "1" and "m-x" in marks[2] and "m-x" in marks[3], "the notepad: 7 → not in → in → at place 1; 3 → not in (dimmed on the keypad too)", marks)
    P2.ev("() => { document.querySelector('#view').scrollTop = 0; }")
    shot(P2.page, "p05-phone-typed")
    P2.ev("() => { document.querySelector('#view').scrollTop = 99999; }")
    shot(P2.page, "p06-phone-notepad")
    P2.page.locator("#view .cv-mine .bt .btn").tap(); P2.page.wait_for_timeout(150)
    check(P2.ev("() => Array.from(document.querySelectorAll('#view .cv-mine .code span')).map(s => s.textContent).join('')") == c2, "«Show»: the player's own code")
    P2.clear()
    g2 = "".join([c for c in "0123456789" if c not in "1479"][:4])
    P2.type(g2); P2.go()
    check(wait(lambda: st()["rows"] == [1, 1]), "player 2's guess (%s)" % g2)
    check(P2.wait_kind("show") and "m-p" in P2.ev("() => document.querySelector('#view .cv-pad .btn[data-k=\"7\"]').className"), "the notepad is kept on the next view")
    # a spectator reaction, a phone reload, a TV restart
    SP.tap(T("Ого", "Wow"))
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.bc-react').length") >= 1, 4), "a spectator's reaction flies onto the TV")
    P2.reopen(code)
    check(P2.wait_kind("show", 10) and "m-p" in P2.ev("() => (document.querySelector('#view .cv-pad .btn[data-k=\"7\"]') || {}).className || ''"), "a phone reloaded mid-game: its view back, the notepad kept")
    shot(tv, "p07-tv-duel", 500)
    before = st()
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 10)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game", 10) and st()["rows"] == before["rows"] and st()["codes"] == before["codes"], "the TV restarted: the game goes on")
    check(P1.wait_kind("guess", 10) and P2.wait_kind("show", 10), "… and the phones are back in it")
    # the fair ending: player 1 cracks it, player 2 has the last turn and misses
    P1.type(c2); P1.go()
    check(wait(lambda: tv.evaluate("() => Bc.party.state().E.sides[0].cr") == 2), "player 1 cracks player 2's code in 2")
    check(not st()["over"] and P2.wait_kind("guess", 6), "the fair rule: player 2 still has the last turn")
    check(re.search(T("Последний ход", "The last turn"), tv.evaluate("() => TV.current().root.querySelector('.bc-status-text').textContent")), "the TV says so")
    shot(tv, "p08-tv-cracked", 900)
    g3 = "".join([c for c in "0123456789" if c not in g2 and c != "1"][:4])
    P2.type(g3); P2.go()
    check(wait(lambda: st().get("over")), "player 2 misses: the game is over")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "final", 10), "the final screen")
    fin = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-safe .bc-tumblers')).map(t => Array.from(t.querySelectorAll('.bc-sym')).map(s => s.textContent).join(''))")
    check(sorted(fin) == sorted(["1479", c2]) and re.search(names[0], tv.evaluate("() => TV.current().root.querySelector('.bc-winner-name').textContent")), "player 1 wins; both codes opened with every guess", fin)
    shot(tv, "p09-final", 600)
    check(P1.wait_kind("msg", 8) and P2.wait_kind("msg", 8) and "1479" in P2.body() and c2 in P1.body(), "the phones show the result and both codes")
    shot(P1.page, "p10-phone-end")
    P1.tap(T("Реванш", "Rematch"), 8)
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game" and tv.evaluate("() => Bc.party.state().E.first") == 1, 10), "«Rematch» from the phones: player 2 guesses first")

    # ---------------------------------------------------------------- game 2: a race of words
    tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.mode = 'race'; Bc.cfg.kind = 'words'; Bc.cfg.dict = LANG; Bc.cfg.timer = 0; Bc.saveCfg(); Bc.party.changed(); TV.home(); TV.go('lobby'); }")
    wait(lambda: tv.evaluate("() => TV.current().name") == "lobby"); tv.wait_for_timeout(400)
    tv.evaluate("() => Bc.party.start() && TV.go('game')")
    check(P1.wait_kind("set") and P2.wait_kind("set") and P1.ev("() => document.querySelectorAll('#view .cv-kb .btn').length") == (32 if LANG == "ru" else 26), "a race of words: the letter keyboard on the phones")
    w1, w2 = tv.evaluate("() => { const sp = Bc.party.state().E.spec; return [Bulls.randomCode(sp, Bulls.rng('w1')), Bulls.randomCode(sp, Bulls.rng('w2'))]; }")
    bad = "абвгд" if LANG == "ru" else "xqzvw"
    P1.type(bad); P1.go()
    check(wait(lambda: re.search(T("нет в словаре", "isn.t in the word list"), P1.err()), 5) and P1.typed() == bad, "a made-up word as the secret: the TV refuses it, the letters stay", (P1.err(), P1.typed()))
    shot(P1.page, "p11-phone-word-refused")
    P1.clear(); P1.type(w1); P1.go()
    P2.type(w2); P2.go()
    check(wait(lambda: st().get("ephase") == "play"), "both secret words set (%s, %s)" % (w1, w2))
    check(P1.wait_kind("guess") and P2.wait_kind("guess"), "a race: both phones guess at once")
    guesses = tv.evaluate("() => { const sp = Bc.party.state().E.spec, r = Bulls.rng('g'), out = []; while (out.length < 3) { const w = Bulls.randomCode(sp, r, 2); if (out.indexOf(w) < 0) out.push(w); } return out; }")
    guesses = [g for g in guesses if g not in (w1, w2)][:2]
    P2.type(guesses[0]); P2.go()
    check(wait(lambda: st()["rows"][1] == 1), "player 2 guesses first (%s)" % guesses[0])
    P2.type(guesses[1]); P2.go()
    check(wait(lambda: st()["rows"][1] == 2) and st()["rows"][0] == 0, "… and again, while player 1 still thinks")
    shot(P2.page, "p12-phone-race")
    P1.type(w2); P1.go()
    check(wait(lambda: st().get("over"), 6), "player 1 cracks it in one: player 2 (two guesses already) can't catch up")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "final", 10) and st()["winner"] == 0, "the race is won with the fewest guesses")
    shot(tv, "p13-race-final", 500)

    # ---------------------------------------------------------------- game 3: teams of two (phones over the API)
    from perfkit import HubPhone
    tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.mode = 'duel'; Bc.cfg.kind = 'digits'; Bc.cfg.np = 4; Bc.cfg.teams = true; Bc.saveCfg(); Bc.party.changed(); TV.home(); TV.go('lobby'); }")
    wait(lambda: tv.evaluate("() => TV.current().name") == "lobby")
    api = [HubPhone(PORT, code, n) for n in T(["Гоша", "Даша"], ["Dan", "Eve"])]
    SP.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: tv.evaluate("() => Bc.party.state().seats.slice(0, 4).every(s => s.pid)"), 10), "four phones, four seats (two teams)")
    tv.evaluate("() => Bc.party.start() && TV.go('game')")
    seats = tv.evaluate("() => Bc.party.state().seats.slice(0, 4).map(s => s.pid)")
    by = {p.id: p for p in api}
    views = lambda: tv.evaluate("() => { const c = Bc.party.cur(), o = {}; for (const k in c) o[k] = [c[k].id, c[k].kind]; return o; }")
    wait(lambda: all(views().get(s, ["", ""])[1] == "set" for s in seats), 8)
    # team A (seats 1, 3) and team B (seats 2, 4): one phone of each team sets its code
    def act(seat, value):
        sid = seats[seat]
        v = views()[sid][0]
        if sid in by:
            by[sid].event("action", value, v)
        else:
            pp = [p for p in ph if tv.evaluate("(i) => Bc.party.state().players[i].name", sid) == p.name][0]
            pp.ev("(a) => fetch('/api/rooms/' + a[0] + '/event', {method: 'POST', body: JSON.stringify({id: JSON.parse(localStorage.getItem('party:room:' + a[0])).id, key: JSON.parse(localStorage.getItem('party:room:' + a[0])).key, view_id: a[1], type: 'action', value: a[2]})})", [code, v, value])
    act(0, "s:1234"); wait(lambda: st()["codes"][0] == "1234", 5)
    act(3, "s:5678")
    check(wait(lambda: st().get("ephase") == "play") and st()["codes"] == ["1234", "5678"], "each team's code set by one of its phones")
    tv.wait_for_timeout(2000)
    order = []
    for k, g in enumerate(["0912", "3456", "9012", "7890"]):
        E = tv.evaluate("() => Bc.party.state().E")
        s = E["turn"]
        gs = tv.evaluate("(s) => Bulls.guesser(Bc.party.state().E, s)", s)
        order.append(gs)
        for attempt in range(3):         # an event for a view that was just replaced is refused as stale: send it again
            wait(lambda: views().get(seats[gs], ["", ""])[1] == "turn", 5)
            act(gs, "g:" + g)
            if wait(lambda: sum(st()["rows"]) == k + 1, 4):
                break
    check(order == [0, 1, 2, 3], "teammates take turns: players 1, 2, 3, 4 (A, B, A, B)", order)
    shot(tv, "p14-teams", 400)

    # ---------------------------------------------------------------- game 4: a phone against the hard computer
    tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.np = 2; Bc.cfg.teams = false; Bc.cfg.mode = 'ai'; Bc.cfg.level = 'hard'; Bc.fixSeats(); Bc.saveCfg(); Bc.party.changed(); TV.home(); TV.go('lobby'); }")
    wait(lambda: tv.evaluate("() => TV.current().name") == "lobby"); tv.wait_for_timeout(500)
    tv.evaluate("() => Bc.party.start() && TV.go('game')")
    pidA = tv.evaluate("() => Bc.party.state().seats[0].pid")
    PA = [p for p in ph if tv.evaluate("(i) => Bc.party.state().players[i].name", pidA) == p.name][0]
    check(PA.wait_kind("set", 8) and st()["codes"][1], "game 4: the computer's code is set at once, the phone sets its own")
    PA.type("2580"); PA.go()
    check(wait(lambda: st().get("ephase") == "play"), "the game starts")
    for k in range(4):
        if not PA.wait_kind("guess", 15) or st().get("over"):
            break
        gk = tv.evaluate("(k) => Bulls.pick(Bc.party.state().E, 0, 'medium', {seed: 'p' + k})", k)
        PA.type(gk); PA.go()
        wait(lambda: st()["rows"][0] == k + 1, 5)
        wait(lambda: st()["rows"][1] == k + 1 or st().get("over"), 15)
    E = tv.evaluate("() => Bc.party.state().E")
    cg = [r2["g"] for r2 in E["sides"][1]["rows"]]
    check((len(cg) >= 3 or (st().get("over") and len(cg) >= 2)) and all(tv.evaluate("(g) => Bulls.valid(Bc.party.state().E.spec, g).ok", g) for g in cg) and len(set(cg)) == len(cg), "the computer answers with valid, fresh guesses", cg)
    PA.ev("() => { document.querySelector('#view').scrollTop = 99999; }")
    shot(PA.page, "p15-phone-computer")
    shot(tv, "p16-tv-computer", 400)
    perf_post_check(tv, "bulls", tv.evaluate("() => Bc.VERSION"), NAMES)
    b.close()


if __name__ == "__main__":
    main()
