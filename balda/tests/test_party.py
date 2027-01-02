#!/usr/bin/env python3
"""«Балда» / Balda end to end: a real hub on 127.0.0.1:8916 (en) / 8917 (ru) with a temporary state (BALDA_HUB=cs runs
the C# hub of the .tpk shell instead, BALDA_HUB=lg the LG service hub), the TV page over HTTP as in the shell, emulated
phones (iPhone 13, touch). The words are chosen by the test (the engine in the TV page) and made on the phones by
tapping and by sliding a finger (CDP touch events).

  Game 1 · phone against phone, a spectator, a host on a phone, 60 s a move
    lobby: QR, three phones, the third watches by itself, a phone becomes the host, changes a rule and starts · the
    board fits a 390 px phone · refused on the phone with the reason, before anything is sent: an empty square far
    from the letters, a letter before the new one, a jump in the path, a word that misses the new letter · a word by
    taps and a word by a slide · refused by the TV, shown on the phone (same view, same seconds, the path kept): a
    word played before, a word the dictionary doesn't know → «Ask» → the other phone votes yes → played, remembered ·
    while a finger slides (and while a key is held) an update of the view waits: the board is the same element, the
    path goes on · undo asked on one phone, agreed on the other · a pass (asked twice) · a spectator reaction, a phone
    reload and a TV restart mid-game · everyone passes twice: the final screen, the phones, a rematch from the phones
  Game 2 · phone against the hard computer: a hint on the phone (dashed on the board), the computer answers with legal
    words, undo at once

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="balda-hub-")
NAMES = T(["Аня", "Борис", "Вика"], ["Anna", "Ben", "Cara"])
CFG = {"dict": LANG, "size": 5, "np": 2, "timer": 0, "check": "vote", "hints": True, "undo": True, "seats": ["phone", "phone", "phone", "phone"]}
BIGGEST = [0, ""]
ST = "() => { const G = Bd.party.state(); if (!G || !G.E) return {}; const E = G.E; return { k: G.step && G.step.k, turn: E.turn, n: E.moves.length, over: E.over, phase: G.phase, scores: E.scores, cells: E.cells, seats: G.seats.map(s => s.pid) }; }"
BTN = "#view .opts .btn, #view .bd-acts .btn, #view .bd-go .btn, #view .nextbox .btn, #view .hostbox .btn, #view .actions .btn"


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
          const m = /gv-(word|show)/.exec(v.className); if (m && v.querySelector('.gd.bd')) return m[1];
          if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }""")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .kicker') || document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def err(self):
        return self.ev("() => { const e = document.querySelector('#view .bd-err'); return e && !e.hidden ? e.textContent : ''; }")

    def word(self):
        return self.ev("() => { const e = document.querySelector('#view .bd-word'); return e ? e.textContent : ''; }")

    def path(self):
        return self.ev("""() => Array.from(document.querySelectorAll('#view .gd.bd .gc.is-path')).map(c => [+(c.querySelector('.bn') || {textContent: '1'}).textContent, +c.getAttribute('data-i')])
          .sort((a, b) => a[0] - b[0]).map(x => x[1])""")

    def view_id(self):
        return self.ev("() => { const v = document.querySelector('#view'); return v ? v.getAttribute('data-vid') || (window.__lastView || '') : ''; }")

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

    def cell_center(self, i):
        bx = self.page.locator("#view .gd.bd .gc[data-i='%d']" % i).bounding_box()
        return (bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)

    def touch(self, kind, pt=None):
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": pt[0], "y": pt[1]}] if pt else []})

    def cell(self, i, pause=90):
        """a tap on a square (touch start + end at its centre)"""
        p = self.cell_center(i)
        self.touch("touchStart", p); self.page.wait_for_timeout(30); self.touch("touchEnd"); self.page.wait_for_timeout(pause)

    def key(self, letter):
        self.page.locator("#view .bd-kb .btn").filter(has_text=re.compile("^" + re.escape(letter.upper()) + "$")).first.tap()
        self.page.wait_for_timeout(100)

    def slide(self, path, hold=False):
        pts = [self.cell_center(i) for i in path]
        self.touch("touchStart", pts[0])
        for a, b in zip(pts, pts[1:]):
            for k in range(1, 7):
                self.touch("touchMove", (a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6)); self.page.wait_for_timeout(12)
        if not hold:
            self.touch("touchEnd"); self.page.wait_for_timeout(120)

    def make(self, mv, how="tap"):
        """the new letter and the word of a move, on the phone (not sent)"""
        self.cell(mv["c"])
        wait(lambda: self.ev("() => !!document.querySelector('#view .bd-kb')"), 3)
        self.page.wait_for_timeout(500)
        self.key(mv["l"])
        if how == "slide":
            self.slide(mv["path"])
        else:
            for i in mv["path"]:
                self.cell(i, 50)
        return self.path() == mv["path"]


def run(pw):
    b = pw.chromium.launch()
    dev = pw.devices["iPhone 13"]
    base = serve_static(os.path.join(ROOT, "src"))
    tvc = b.new_context(viewport={"width": 1920, "height": 1080})
    tvc.add_init_script("localStorage.setItem('tv.balda.cfg', %s)" % json.dumps(json.dumps(CFG)))
    tv = tvc.new_page()
    watch(tv, "tv")
    measure(tv)
    url = "%s/index.html?%shub=%s" % (base, LANGQ, HUB)
    tv.goto(url)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    st = lambda: tv.evaluate(ST)
    cur = lambda pid: tv.evaluate("(p) => (Bd.party.cur()[p] || {}).id", pid)
    wait(lambda: tv.evaluate("() => Bd.ready(LANG)"), 10)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "lobby"), "the lobby")
    code = wait(lambda: tv.evaluate("() => Bd.party.state() && Bd.party.state().code"), 10)
    check(code and wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bd-qr svg')"), 5), "a room with a QR code", code)
    ph = [Phone(b, dev, n) for n in NAMES]
    for p in ph:
        p.join(code)
        wait(lambda: tv.evaluate("() => Object.keys(Bd.party.state().players).length") >= ph.index(p) + 1, 8)
    check(wait(lambda: tv.evaluate("() => Bd.party.state().seats.slice(0, 2).every(s => s.pid)"), 8), "the first two phones take seats 1 and 2")
    check(ph[2].wait_kind("choice") and re.search(T("зритель", "spectator"), ph[2].kicker()), "the third phone watches", ph[2].kicker())
    shot(tv, "p01-lobby")
    pid = tv.evaluate("() => Bd.party.state().seats.slice(0, 2).map(s => s.pid)")
    names = [tv.evaluate("(i) => Bd.party.state().players[i].name", x) for x in pid]
    P1 = [p for p in ph if p.name == names[0]][0]
    P2 = [p for p in ph if p.name == names[1]][0]
    SP = [p for p in ph if p not in (P1, P2)][0]
    # the host: player 1 takes the role from the phone, changes the timer and starts
    P1.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Bd.party.role().id()") == pid[0]) and wait(lambda: P1.kicker() == T("Ты ведущий", "You are the host"), 8), "a phone becomes the host", P1.kicker())
    P1.tap(T("Таймер", "Timer"))
    check(wait(lambda: tv.evaluate("() => Bd.cfg.timer") == 60), "the host changes the timer from the phone (60 s)")
    shot(P1.page, "p02-phone-host")
    P1.tap(T("Начать игру", "Start game"))
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game" and st().get("k") in ("start", "turn"), 8), "the host starts the game")
    check(P1.wait_kind("word") and P2.wait_kind("show"), "player 1's phone: the board to make a word; player 2's: the board to look at")
    E = tv.evaluate("() => Bd.party.state().E")
    cw = P1.ev("() => document.querySelector('#view .gd.bd .gc').getBoundingClientRect().width")
    check(cw >= 56 and P1.ev("() => document.querySelector('#view .gd.bd').getBoundingClientRect().right <= 392"), "the 5 × 5 board fits a 390 px phone (squares %d px)" % cw)
    check(P1.ev("() => document.querySelectorAll('#view .gd.bd .gc.c-w').length") == 10 and P1.ev("(w) => Array.from(document.querySelectorAll('#view .gd.bd .gc.is-start b')).map(b => b.textContent).join('') === w.toUpperCase()", E["start"]),
          "the 10 squares for a new letter are lit, the starting word is on darker tiles")
    shot(P1.page, "p03-phone-turn")
    tid = cur(pid[0])
    t0 = tv.evaluate("(p) => (Bd.party.cur()[p] || {}).timer", pid[0])
    check(t0 and t0.get("seconds") == 60, "the turn's countdown: 60 s from its first send", t0)
    # refused on the phone, with the reason
    far = [i for i in range(25) if i < 5 or i >= 20][0]
    P1.cell(far)
    check(re.search(T("рядом с другими", "touch another"), P1.err()), "an empty square far from the letters: «the new letter must touch another letter»", P1.err())
    P1.cell(12)
    check(re.search(T("Сначала", "First"), P1.err()), "a letter before the new one: «first pick an empty square»", P1.err())
    mv = tv.evaluate("() => Balda.pick(Bd.party.state().E, 'hard', {seed: 'p1'})")
    P1.cell(mv["c"])
    check(wait(lambda: P1.ev("() => !!document.querySelector('#view .bd-kb')"), 3) and P1.ev("(c) => document.querySelector('#view .gc[data-i=\"' + c + '\"]').classList.contains('is-pick')", mv["c"]), "a free square: it is marked and the keyboard opens")
    check(P1.ev("() => document.querySelectorAll('#view .bd-kb .btn').length") == (32 if LANG == "ru" else 26), "the keyboard has the whole alphabet")
    shot(P1.page, "p04-phone-keyboard")
    P1.key(mv["l"])
    check(P1.ev("(c) => document.querySelector('#view .gc[data-i=\"' + c + '\"]').classList.contains('is-new')", mv["c"]) and not P1.ev("() => !!document.querySelector('#view .bd-kb')"), "the letter goes into the square, the keyboard closes")
    P1.cell(mv["path"][0])
    jump = [i for i in range(25) if E["cells"][i] != "." and abs(i - mv["path"][0]) not in (0, 1, 5)][0]
    P1.cell(jump)
    check(re.search(T("соседней", "neighbouring"), P1.err()) and P1.path() == [mv["path"][0]], "a jump: «the next letter must be in a neighbouring square», the path unchanged", (P1.err(), P1.path()))
    if mv["path"][0] != mv["c"]:
        P1.tap(T("Готово", "Done"))
        check(re.search(T("через новую", "through the new"), P1.err()) and st()["n"] == 0, "«Done» on a word that misses the new letter: refused on the phone (nothing sent)", P1.err())
    P1.cell(mv["path"][0])
    check(P1.path() == [], "a tap on the last letter takes it back")
    for i in mv["path"]:
        P1.cell(i, 50)
    check(P1.path() == mv["path"] and P1.word().startswith(mv["w"].upper()), "the word by taps: %s" % P1.word(), (P1.path(), P1.word()))
    shot(P1.page, "p05-phone-word")
    P1.tap(T("Готово", "Done"))
    check(wait(lambda: st().get("n") == 1), "«Done»: the word is played on the TV")
    check(st()["scores"][0] == len(mv["w"]), "player 1 gets %d points" % len(mv["w"]))
    check(P1.wait_kind("show") and P2.wait_kind("word"), "player 2's turn now")
    shot(tv, "p06-tv-word", 500)
    # player 2: a word played before (refused by the TV), then one the dictionary doesn't know → ask → yes
    mv2 = tv.evaluate("() => Balda.pick(Bd.party.state().E, 'hard', {seed: 'p2'})")
    tv.evaluate("(w) => { Bd.party.state().E.used[w] = 1; }", mv2["w"])
    tid2 = cur(pid[1])
    P2.make(mv2, "slide")
    check(P2.path() == mv2["path"], "the word by a slide of the finger (%s)" % mv2["w"].upper(), (P2.path(), mv2["path"]))
    P2.tap(T("Готово", "Done"))
    check(wait(lambda: re.search(T("уже было", "already been played"), P2.err()), 5), "a word played before: the TV refuses it, the phone says why", P2.err())
    check(cur(pid[1]) == tid2 and P2.path() == mv2["path"] and st()["n"] == 1, "… the same view (the same countdown), the path still there to change")
    t2 = tv.evaluate("(p) => (Bd.party.cur()[p] || {}).timer", pid[1])
    check(t2 and t2.get("seconds") == 60, "the view sent again keeps the seconds of its first send", t2)
    shot(P2.page, "p07-phone-refused")
    tv.evaluate("(w) => { delete Bd.party.state().E.used[w]; }", mv2["w"])
    unk = tv.evaluate("""() => { const E = Bd.party.state().E, d = Balda.dict(E.lang);
      for (const c of Balda.placeable(E)) for (const nb of Balda.nbrs(E.n, c)) { if (E.cells[nb] === '.') continue;
        for (const nb2 of Balda.nbrs(E.n, nb)) { if (E.cells[nb2] === '.' || nb2 === c) continue;
          for (const l of (LANG === 'en' ? 'eaoi' : 'оеаи')) { const r = Balda.check(E, c, l, [nb2, nb, c]); if (r.why === 'unknown') return {c, l, path: [nb2, nb, c], w: r.word}; } }
        for (const l of d.alpha) { const r = Balda.check(E, c, l, [nb, c]); if (r.why === 'unknown') return {c, l, path: [nb, c], w: r.word}; } } return null; }""")
    P2.tap(T("Сброс", "Reset")); P2.tap(T("Сброс", "Reset"))
    check(P2.path() == [] and not P2.ev("() => !!document.querySelector('#view .gc.is-new')"), "«Reset» twice: the word, then the new letter")
    P2.make(unk)
    P2.tap(T("Готово", "Done"))
    check(wait(lambda: re.search(T("нет в словаре", "isn.t in the dictionary"), P2.err()), 5), "a word not in the dictionary: the phone says why (%s)" % unk["w"].upper(), P2.err())
    check(wait(lambda: any(re.search(T("Засчитать", "Ask"), x) for x in P2.buttons()), 4), "… and offers «Ask: %s?»" % unk["w"].upper(), P2.buttons())
    P2.tap(T("Засчитать", "Ask"))
    check(P1.wait_kind("choice") and re.search(unk["w"].upper(), P1.body()), "the other phone gets the vote «Does it count?»", P1.body())
    check(re.search(T("Голосуем", "Voting"), P2.kicker()) or P2.kind() == "show", "the asking phone waits")
    shot(P1.page, "p08-phone-vote")
    shot(tv, "p09-tv-vote")
    P1.tap(T("Да, засчитать", "Yes, it counts"))
    check(wait(lambda: st().get("n") == 2), "yes: the word is played")
    check(tv.evaluate("(w) => Bd.customList(LANG).indexOf(w) >= 0", unk["w"]), "… and remembered as an accepted word")
    # player 1: a slide interrupted by an update of the view (player 2 asks to undo): the board stays, the path goes on
    check(P1.wait_kind("word"), "player 1's turn again")
    mv3 = tv.evaluate("() => Balda.pick(Bd.party.state().E, 'medium', {seed: 'p3'})")
    P1.cell(mv3["c"]); wait(lambda: P1.ev("() => !!document.querySelector('#view .bd-kb')"), 3)
    # a key held down while the view changes (the TV sends the view again with a note): the tap still counts
    P1.page.wait_for_timeout(700)                       # the keyboard has scrolled into view
    kb = P1.page.locator("#view .bd-kb .btn").filter(has_text=re.compile("^" + re.escape(mv3["l"].upper()) + "$")).first.bounding_box()
    kp = (kb["x"] + kb["width"] / 2, kb["y"] + kb["height"] / 2)
    v0 = cur(pid[0])
    P1.touch("touchStart", kp)
    tv.evaluate("() => { const G = Bd.party.state(); G.flash = G.flash || {}; G.flash[0] = {n: 90, text: '%s'}; Bd.party.changed(); }" % T("Проверка связи", "Just a note"))
    P1.page.wait_for_timeout(250)
    P1.touch("touchEnd"); P1.page.wait_for_timeout(300)
    kh = (cur(pid[0]) == v0, P1.ev("(c) => document.querySelector('#view .gc[data-i=\"' + c + '\"]').classList.contains('is-new')", mv3["c"]), P1.err())
    check(kh[0] and kh[1] and kh[2] == T("Проверка связи", "Just a note") and P1.ev("(c) => document.querySelector('#view .gc[data-i=\"' + c + '\"]').classList.contains('is-new')", mv3["c"]) and P1.err() == T("Проверка связи", "Just a note"),
          "a key held while the view is sent again: the letter still goes in, then the view shows what came", kh)
    # a slide while the other phone asks to undo (a new view for this phone): the board stays, the slide goes on
    P1.ev("() => { window.__bd = document.querySelector('#view .gd.bd'); }")
    P1.slide(mv3["path"][:2], hold=True)
    tv.evaluate("() => Bd.party.askUndo(1)")
    wait(lambda: tv.evaluate("() => !!Bd.party.state().undo"), 4)
    P1.page.wait_for_timeout(500)
    same = P1.ev("() => window.__bd === document.querySelector('#view .gd.bd')")
    pts = [P1.cell_center(i) for i in mv3["path"]]
    for a, b2 in zip(pts[1:], pts[2:]):
        for k in range(1, 7):
            P1.touch("touchMove", (a[0] + (b2[0] - a[0]) * k / 6, a[1] + (b2[1] - a[1]) * k / 6)); P1.page.wait_for_timeout(12)
    P1.touch("touchEnd"); P1.page.wait_for_timeout(400)
    check(same, "while a finger slides, a new view waits: the board is the same element")
    check(P1.path() == mv3["path"], "… the slide goes on to the end of the word, then the view updates (%s)" % mv3["w"].upper(), (P1.path(), mv3["path"]))
    check(wait(lambda: any(re.search(T("Отменить его ход", "Take it back"), x) for x in P1.buttons()), 4), "… and then shows the undo request")
    P1.tap(T("Отменить его ход", "Take it back"))
    check(wait(lambda: st().get("n") == 1 and st()["turn"] == 1), "undo agreed: player 2's word is taken back, player 2 to move again")
    check(P2.wait_kind("word"), "player 2's phone has the move again")
    # a pass, asked twice
    P2.tap(T("Пропустить", "Pass"))
    check(wait(lambda: any(re.search(T("Да, пропустить", "Yes, pass"), x) for x in P2.buttons()), 4) and st()["n"] == 1, "«Pass» asks again first")
    P2.tap(T("Да, пропустить", "Yes, pass"))
    check(wait(lambda: st().get("n") == 2 and st()["turn"] == 0), "the move is passed")
    # a spectator reaction, a phone reload, a TV restart
    SP.tap(T("Ого", "Wow"))
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.bd-react').length") >= 1, 4), "a spectator's reaction flies onto the TV")
    P1.reopen(code)
    check(P1.wait_kind("word", 10), "a phone reloaded mid-game gets its turn back")
    before = st()
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 10)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game", 10) and st()["cells"] == before["cells"], "the TV restarted: the game goes on")
    check(P1.wait_kind("word", 10) and P2.wait_kind("show", 10), "… and the phones are back in it")
    # everyone passes twice: the end
    for k in range(5):
        if st().get("over") or st().get("phase") != "game":
            break
        who = P1 if st()["turn"] == 0 else P2
        n0 = st()["n"]
        who.wait_kind("word", 8)
        who.tap(T("Пропустить", "Pass")); who.tap(T("Да, пропустить", "Yes, pass"))
        wait(lambda: st().get("n") == n0 + 1 or st().get("over") or st().get("phase") != "game", 6)
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "final", 10), "everyone passed twice: the final screen")
    shot(tv, "p10-final", 600)
    check(P1.wait_kind("msg", 8) and P2.wait_kind("msg", 8), "the phones show the result")
    shot(P1.page, "p11-phone-end")
    P1.tap(T("Реванш", "Rematch"), 8)
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game" and tv.evaluate("() => Bd.party.state().E.first") == 1, 10), "«Rematch» from the phones: player 2 moves first")

    # ---------------------------------------------------------------- game 2: a phone against the hard computer
    tv.evaluate("() => { Bd.party.backToLobby(); Bd.cfg.seats[1] = 'hard'; Bd.cfg.timer = 0; Bd.saveCfg(); Bd.party.changed(); TV.home(); TV.go('lobby'); }")
    wait(lambda: tv.evaluate("() => TV.current().name") == "lobby")
    tv.wait_for_timeout(400)
    tv.evaluate("() => Bd.party.start() && TV.go('game')")
    pidA = tv.evaluate("() => Bd.party.state().seats[0].pid")
    PA = P1 if tv.evaluate("(i) => Bd.party.state().players[i].name", pidA) == P1.name else (P2 if tv.evaluate("(i) => Bd.party.state().players[i].name", pidA) == P2.name else SP)
    check(PA.wait_kind("word", 8), "game 2: a phone against the hard computer")
    PA.tap(T("Подсказка", "Hint"))
    check(wait(lambda: PA.ev("() => document.querySelectorAll('#view .gc.is-hint').length") >= 2, 8), "«Hint»: a word dashed on the phone's board")
    hw = tv.evaluate("() => Bd.party.hintState().mv")
    check(hw and re.search(hw["w"].upper(), PA.body()), "… and in words (%s)" % (hw and hw["w"].upper()))
    shot(PA.page, "p12-phone-hint")
    PA.make(hw, "slide")
    PA.tap(T("Готово", "Done"))
    check(wait(lambda: st().get("n") == 1), "the hinted word is played")
    check(wait(lambda: st().get("n") == 2, 12), "the computer answers")
    Eh = tv.evaluate("() => Bd.party.state().E")
    ai = Eh["moves"][1]
    check(ai.get("pass") or (len(ai["w"]) >= 2 and tv.evaluate("(w) => Balda.dict(LANG).find(w) > 0 && Balda.dict(LANG).find(w) <= 3", ai["w"])), "the computer's word is a real one it knows (%s)" % ai.get("w"))
    PA.wait_kind("word", 6)
    PA.tap(T("Отменить", "Undo"))
    check(wait(lambda: st().get("n") == 0), "undo against the computer: at once (my word and its answer)")
    shot(tv, "p13-tv-computer", 300)
    # a few rounds for the pictures: the phone slides its words, the computer answers
    for k in range(5):
        if not PA.wait_kind("word", 15) or st().get("over"):
            break
        mvk = tv.evaluate("(k) => Balda.pick(Bd.party.state().E, 'medium', {seed: 'mid' + k})", k)
        if not mvk:
            break
        n0 = st()["n"]
        if k == 4:
            PA.cell(mvk["c"]); wait(lambda: PA.ev("() => !!document.querySelector('#view .bd-kb')"), 3); PA.page.wait_for_timeout(500); PA.key(mvk["l"])
            PA.slide(mvk["path"], hold=True)
            PA.page.wait_for_timeout(200)
            PA.page.evaluate("() => { document.querySelector('#view').scrollTop = 0; }")
            shot(PA.page, "p15-phone-midgame", 100)
            PA.touch("touchEnd"); PA.page.wait_for_timeout(200)
        else:
            PA.make(mvk, "slide")
        PA.tap(T("Готово", "Done"))
        wait(lambda: st().get("n") == n0 + 1, 5)
        if k == 4:
            shot(tv, "p14-midgame", 650)
        wait(lambda: st().get("n") == n0 + 2 or st().get("over"), 15)
    check(st().get("n", 0) >= 8, "five rounds against the computer, the words slid on the phone", st().get("n"))
    perf_post_check(tv, "balda", tv.evaluate("() => Bd.VERSION"), NAMES)
    b.close()


if __name__ == "__main__":
    main()
