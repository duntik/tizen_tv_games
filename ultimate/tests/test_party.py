#!/usr/bin/env python3
"""«Крестики-нолики Ultimate» end to end: a real hub on 127.0.0.1:8988 (en) / 8989 (ru) with a temporary state
(ULTIMATE_HUB=cs runs the C# hub of the .tpk shell instead, ULTIMATE_HUB=lg the LG service hub), the TV page over HTTP
as in the shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch). The moves are chosen by the test
(the engine in the TV page), made by tapping the phones or with the remote.

  Game 1 · phone against phone, a spectator, a host on a phone
    lobby: QR, two phones take X and O, the third watches by itself, a phone becomes the host, changes a rule and
    starts · the first move: all 81 cells open, the board fits a 390 px phone (cells ≥ 36 px), tap to aim (the
    board the other player is sent to is dashed), «Place X»; the sent-to rule: the other phone has only that board's
    cells, a tap elsewhere is refused with a toast, the TV lights that board · a double tap places too · undo by
    agreement (asked on one phone, agreed on the other) and refused · a small board won: the big mark on the TV and
    the phone · a spectator reaction, a phone reload and a TV restart mid-game · three boards in a row: the winning
    line, the final screen, the evening's score, the phones · «Rematch» from a phone: the other side moves first
  Game 2 · phone against the hard computer: the TV sets the side, the second phone watches, the computer thinks and
    answers (every move legal), undo against the computer at once, the computer wins
  Game 4 · infinite 3 × 3, phone against phone: the oldest mark of the side to move blinks (faded, framed) on its
    phone and the TV, the 4th mark takes it off (it fades out on the TV and the other phone), a line made after the
    removal wins
  Game 3 · classic 3 × 3, the remote against a phone with a 15 s timer: the spectator takes the free side, the remote
    moves with arrows and OK, the phone's countdown keeps its first seconds when the view is sent again, the time
    runs out -> the TV moves for the phone, undo asked on the remote and agreed on the phone, the pause locks the
    phone, a player removed from the TV menu -> the remote wins, the menu

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="ultimate-hub-")
NAMES = T(["Аня", "Борис", "Вика"], ["Anna", "Ben", "Cara"])
CFG = {"mode": "ultimate", "hints": True, "open": False, "timer": 0, "X": "phone", "O": "phone"}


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


BIGGEST = [0, ""]


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
    page.on("request", on_request)


BTN = "#view .opts .btn, #view .actions .btn, #view .gv-side .btn, #view .nextbox .btn, #view .hostbox .btn"


class Phone:
    def __init__(self, browser, device, name):
        self.ctx = browser.new_context(**device)
        self.name = name
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + name)

    def join(self, code):
        self.page.goto("%s/?r=%s" % (HUB, code))
        self.page.fill("#name", self.name)
        self.page.tap("#go")

    def reopen(self, code):
        self.page.close()
        self.page = self.ctx.new_page()
        watch(self.page, "phone:" + self.name)
        self.page.goto("%s/?r=%s" % (HUB, code))

    def ev(self, js, arg=None):
        return self.page.evaluate(js, arg)

    def kind(self):
        return self.ev("""() => { const v = document.querySelector('#view'); if (!v) return '';
          const m = /gv-(target|show)/.exec(v.className); if (m && v.querySelector('.gd.ttt')) return m[1];
          if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }""")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .kicker') || document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .q') || document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def allowed(self):
        """the cells the phone lets the player tap (row by row on the 9 × 9 grid)"""
        return self.ev("() => Array.from(document.querySelectorAll('#view .gd.ttt .gc.c-w')).map(c => +c.getAttribute('data-i')).sort((a, b) => a - b)")

    def marks(self):
        return self.ev("() => { const out = {}; document.querySelectorAll('#view .gd.ttt .gc').forEach(c => { const m = /c-(x|o)/.exec(c.className); if (m) out[c.getAttribute('data-i')] = m[1]; }); return out; }")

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

    def cell(self, i, pause=120):
        for attempt in range(4):
            try:
                self.page.locator("#view .gd.ttt .gc[data-i='%d']" % i).tap(timeout=3000)
                self.page.wait_for_timeout(pause)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping cell %d" % (self.name, i))
        return False

    def toast(self):
        return self.ev("() => { const t = document.getElementById('toast'); return t && /show/.test(t.className) ? t.textContent : ''; }")

    def rect(self, sel):
        return self.ev("(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, r.bottom]; }", sel)


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.ultimate.cfg')) localStorage.setItem('tv.ultimate.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Ut.party.state()")

    def E():
        return TVp().evaluate("Ut.party.state().E")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

    def name_of(p):
        return G()["players"][p]["name"]

    def step():
        g = G()
        return g["step"]["k"] if g and g.get("step") else None

    def tvshot(name, layout=True, pause=400):
        t = TVp()
        shot(t, name, pause)
        if layout:
            o, s = overflow(t), small_text(t)
            check(not o and not s, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], s[:3]))
            clip = t.evaluate("""() => { const root = TV.current().root, bad = [];
              const h = root.querySelector('.tv-hints'); if (!h) return bad; const limit = h.getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll'))) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def tvtext(sel):
        return TVp().evaluate("(s) => { const e = TV.current().root.querySelector(s); return e ? e.textContent : ''; }", sel)

    def side_phone(m):
        p = G()["seats"][m]["pid"]
        return phones[name_of(p)] if p else None

    def rc(g):
        return TVp().evaluate("(g) => Ttt.rc(g)", g)

    def choose(level, seed):
        return TVp().evaluate("(a) => Ttt.pick(Ut.party.state().E, a[0], {seed: a[1]})", [level, seed])

    def phone_move(m, g, how="double"):
        """the phone of side m makes move g (select + «Place», or a double tap)"""
        ph = side_phone(m)
        n0 = len(E()["moves"])
        if not ph.wait_kind("target", 10):
            check(False, "phone %s: its turn (the target board) for move %d" % (ph.name, n0 + 1), (ph.kind(), step()))
            return False
        i = rc(g) if E()["mode"] == "ultimate" else g
        ph.cell(i)
        if how == "double":
            ph.cell(i)
        else:
            ph.tap(T("Поставить", "Place"))
        ok = wait(lambda: len(E()["moves"]) == n0 + 1, 6)
        if not ok:
            check(False, "phone %s: the move at %d reached the TV" % (ph.name, g), (E()["moves"][-3:], ph.allowed()[:9]))
        return ok

    # ------------------------------------------------------------------ game 1: lobby
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    tvshot("01-home")
    explore(tv, "home")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Play opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.ut-qr svg')")), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
        wait(lambda: n in [p["name"] for p in G()["players"].values()])
    check(wait(lambda: len(G()["players"]) == 3), "3 phones joined", len(G()["players"]))
    A, B, C = pid(NAMES[0]), pid(NAMES[1]), pid(NAMES[2])
    check(wait(lambda: G()["seats"]["X"]["pid"] == A and G()["seats"]["O"]["pid"] == B), "the first two phones take X and O", G()["seats"])
    spect = phones[NAMES[2]]
    check(wait(lambda: G()["players"][C].get("watch")) and spect.wait_kind("choice") and re.search(T("зритель", "spectator"), spect.kicker(), re.I), "the third phone watches by itself", spect.kicker())
    pa, pb = phones[NAMES[0]], phones[NAMES[1]]
    check(wait(lambda: re.search(T("крестики", "X \\(crosses\\)"), pa.text())), "the first phone is told it plays X", pa.text())
    host = pa
    host.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Ut.party.role().id()") == A), "a phone becomes the host")
    check(wait(lambda: host.kind() == "choice" and re.search(T("ведущий", "host"), host.kicker(), re.I)), "the host's phone: the rules, the sides and «Start»", host.kicker())
    host.page.screenshot(path=os.path.join(SHOTS, "p01-host-lobby.png"))
    host.tap(T("Подсказка: вкл", "Hint: on"))
    check(wait(lambda: tv.evaluate("() => Ut.cfg.hints") is False), "the host changes a rule from the phone (the hint off)")
    host.tap(T("Подсказка: выкл", "Hint: off"))
    check(wait(lambda: tv.evaluate("() => Ut.cfg.hints") is True), "... and back on")
    tv.wait_for_timeout(400)
    who = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ut-seat-who')).map(e => e.textContent)")
    check(len(who) == 2 and NAMES[0] in who[0] and NAMES[1] in who[1], "the lobby shows the two players on their sides", who)
    tvshot("02-lobby")
    explore(tv, "lobby")
    host.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() in ("start", "turn")), "the host starts the game from the phone")
    check(wait(lambda: tv.evaluate("() => document.querySelector('.ut-banner').classList.contains('is-on')"), 2) and re.search(NAMES[0], tvtext(".ut-plate--x .ut-plate-name")), "the TV: the start banner, X is the first phone")
    tvshot("03-start", layout=False, pause=200)

    # ------------------------------------------------------------------ the first move, the sent-to rule
    check(pa.wait_kind("target") and pb.wait_kind("show"), "X's phone gets the board to play, O's phone watches it")
    check(len(pa.allowed()) == 81, "the first move: all 81 cells can be played", len(pa.allowed()))
    r = pa.rect("#view .gd.ttt .gc")
    bt = pa.rect("#view .gv-side .btn.fire")
    check(r and r[2] >= 36 and bt and bt[4] <= pa.ev("() => innerHeight") + 1, "the board fits a 390 px phone: cells ≥ 36 px (%.1f), «Place» on screen" % (r[2] if r else 0), (r, bt))
    check(pa.ev("() => innerWidth") == 390, "the phone is 390 px wide")
    pa.page.screenshot(path=os.path.join(SHOTS, "p02-first.png"))
    g1 = 4 * 9 + 2                                      # the top right cell of the centre board
    pa.cell(rc(g1))
    check(pa.ev("() => !!document.querySelector('#view .gd.ttt .gc.is-aim')") and len(E()["moves"]) == 0, "a tap aims at a cell (nothing is sent yet)")
    check(pa.ev("() => document.querySelectorAll('#view .gd.ttt .tb.is-dest').length") == 1 and pa.ev("() => Array.from(document.querySelectorAll('#view .gd.ttt .tb')).indexOf(document.querySelector('#view .tb.is-dest'))") == 2,
          "the hint: the board the other player will be sent to (top right) is dashed")
    check(re.search(T("пунктир", "dashed"), pa.body()), "... and the phone says so", pa.body()[:200])
    pa.page.screenshot(path=os.path.join(SHOTS, "p03-aim.png"))
    pa.tap(T("Поставить X", "Place X"))
    check(wait(lambda: E()["moves"] == [g1]), "«Place X»: the move reaches the TV")
    check(pb.wait_kind("target"), "now O's phone has the board to play")
    al = pb.allowed()
    boards = set(tv.evaluate("(l) => l.map(i => Math.floor(Ttt.g(i) / 9))", al))
    check(len(al) == 9 and boards == {2}, "the sent-to rule: O's phone can only play the 9 cells of the top right board", (len(al), boards))
    check(wait(lambda: tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ut-sb')).map((e, i) => e.classList.contains('is-allowed') ? i : -1).filter(i => i >= 0)") == [2]), "the TV lights the top right board only")
    bad_cell = rc(0)
    pb.cell(bad_cell, 60)
    t = wait(lambda: pb.toast(), 2)
    check(re.search(T("Сюда нельзя", "Not there"), t or "") and len(E()["moves"]) == 1, "a tap outside the lit board is refused with a toast", t)
    pb.page.wait_for_timeout(300)
    pb.page.screenshot(path=os.path.join(SHOTS, "p04-sent.png"))
    tvshot("04-turn")
    g2 = 2 * 9 + 4                                      # O in the centre of board 2 -> X to the centre board
    check(phone_move("O", g2, "double") and E()["moves"] == [g1, g2], "a double tap places too")
    check(re.search(T("центральное", "centre"), tvtext(".ut-status-text")), "the TV says where X must play now", tvtext(".ut-status-text"))

    # ------------------------------------------------------------------ undo by agreement
    check(pb.wait_kind("show") and pb.tap(T("Отменить мой ход", "Undo my move")), "O asks to take back their move")
    check(wait(lambda: (G().get("undo") or {}).get("by") == "O"), "the TV keeps the request")
    check(wait(lambda: re.search(T("просит отменить", "asks to undo"), pa.body())), "X's phone shows the request", pa.body()[:160])
    check(re.search(T("просит", "asks"), tvtext(".ut-status-text")), "so does the TV")
    pa.page.screenshot(path=os.path.join(SHOTS, "p05-undo-ask.png"))
    pa.tap(T("Отменить его ход", "Take it back"))
    check(wait(lambda: E()["moves"] == [g1] and E()["turn"] == "O"), "agreed: the move is taken back, O to move again")
    check(pb.wait_kind("target") and len(pb.allowed()) == 9, "O's phone has its turn back")
    check(phone_move("O", g2, "place"), "O moves again")
    pb.tap(T("Отменить мой ход", "Undo my move"))
    check(wait(lambda: re.search(T("просит отменить", "asks to undo"), pa.body())), "asked again")
    pa.tap(T("Нет, играем", "No, play on"))
    check(wait(lambda: not G().get("undo")) and E()["moves"] == [g1, g2], "refused: nothing is taken back")

    # ------------------------------------------------------------------ to the end: X (medium) against O (random)
    seen = {"won": False, "react": False, "reload": False, "restart": False, "mid": False}
    for k in range(120):
        if G()["phase"] != "game" or E()["winner"]:
            break
        e = E()
        m = e["turn"]
        g = choose("medium" if m == "X" else "random", "g1-%d" % k)
        if not phone_move(m, g, "double" if k % 2 else "place"):
            break
        tv.wait_for_timeout(120)
        if not seen["won"] and "X" in E()["boards"] + "" or (not seen["won"] and "O" in E()["boards"]):
            seen["won"] = True
            b = E()["boards"]
            wb = [i for i, ch in enumerate(b) if ch in "XO"][0]
            check(wait(lambda: tv.evaluate("(b) => { const s = TV.current().root.querySelectorAll('.ut-sb')[b]; return s.classList.contains('is-won') && /ut-ab[xo]/.test(s.querySelector('.ut-big').className); }", wb), 3),
                  "a small board won: the TV covers it with a big mark")
            phw = side_phone("O" if E()["turn"] == "O" else "X")
            check(wait(lambda: phw.ev("(b) => { const t = document.querySelectorAll('#view .gd.ttt .tb')[b]; return !!t && t.classList.contains('won'); }", wb), 5), "... and so do the phones")
            tvshot("05-board-won", layout=False, pause=700)
            phw.page.screenshot(path=os.path.join(SHOTS, "p06-board-won.png"))
        if k == 6 and not seen["react"]:
            seen["react"] = True
            spect.tap(T("Ого", "Wow"))
            check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.ut-react').length") >= 1, 4) and NAMES[2] in tv.evaluate("() => (document.querySelector('.ut-react') || {}).textContent || ''"),
                  "a spectator's reaction floats on the TV with the name")
        if k == 9 and not seen["reload"]:
            seen["reload"] = True
            ph = side_phone(E()["turn"])
            ph.reopen(code)
            check(ph.wait_kind("target", 10) and len(ph.allowed()) == len(tv.evaluate("() => Ttt.legal(Ut.party.state().E)")), "a reloaded phone gets its board and its turn back")
        if k == 13 and not seen["restart"]:
            seen["restart"] = True
            before = E()
            tv.wait_for_timeout(500)
            old = tv
            tv = tv_ctx.new_page()
            state["tv"] = tv
            watch(tv, "tv")
            measure(tv)
            tv.goto(URL)
            old.close()
            wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
            tv.wait_for_timeout(600)
            sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")
            check(re.search(T("Продолжить", "Continue"), sub), "after a TV restart the home screen offers to continue", sub)
            tv_press_id("play")
            check(wait(lambda: screen(tv) == "game", 10) and E()["moves"] == before["moves"] and E()["turn"] == before["turn"], "the game resumes with the same moves and the same side to move")
        if k == 22 and not seen["mid"]:
            seen["mid"] = True
            tvshot("06-midgame")
    check(seen["won"], "a small board was won during the game")
    check(wait(lambda: E()["winner"] is not None, 5), "the game ends", E()["winner"])
    w = E()["winner"]
    if w in ("X", "O"):
        check(wait(lambda: tv.evaluate("() => !!document.querySelector('.ut-wline.is-on')"), 3), "three boards in a row: the winning line is drawn on the TV")
        wph = side_phone(w)
        check(wait(lambda: wph.kind() == "show" and wph.ev("() => document.querySelectorAll('#view .gd.ttt .tb.is-line').length") == 3, 3), "the winner's phone shows the final board with the three boards of the line")
        wph.page.screenshot(path=os.path.join(SHOTS, "p07-win.png"))
        tvshot("07-win", layout=False, pause=1100)
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "-> the final screen", (G()["phase"], screen(tv)))
    wid = G()["seats"][w]["pid"] if w in ("X", "O") else None
    check(w == "X" and G()["score"].get("p:" + A) == 1, "X (medium play) wins: a point in the evening's score", (w, G()["score"]))
    check(wid is None or name_of(wid) in tvtext(".ut-winner-name"), "the final screen names the winner")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.ut-final-board .ut-c > i[class*=ut-a]').length") == len(E()["moves"]), "the final screen shows the whole board")
    tvshot("08-final")
    perf_post_check(tv, "ultimate", "1.1.0", NAMES)
    explore(tv, "final")
    if wid:
        wp = phones[name_of(wid)]
        check(wait(lambda: wp.kind() == "msg" and re.search(T("Победа", "You won"), wp.kicker())), "the winner's phone: «You won!» with the evening's score", wp.kicker())
        lp = pb if wid == A else pa
        check(wait(lambda: re.search(T("Победа: ", "Winner: "), lp.kicker())), "the other phone names the winner", lp.kicker())
    check(not any(re.search(T("Реванш", "Rematch"), b) for b in spect.buttons()), "the spectator gets no vote")
    pb.tap(T("Реванш", "Rematch"))
    check(wait(lambda: screen(tv) == "game" and G()["games"] == 2), "«Rematch» from a phone: a new game")
    check(E()["first"] == "O" and E()["turn"] == "O" and pb.wait_kind("target"), "... the other side (O) moves first")

    # ------------------------------------------------------------------ game 2: a phone against the hard computer
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and G()["paused"], "Back during a game: the pause menu")
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i = [k for k, t in enumerate(labels) if re.search(T("Закончить", "End this game"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i[0])
    tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => document.querySelectorAll('.tv-dialog').length") >= 1)
    tv.wait_for_timeout(200)
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')); TV.focus(b[b.length - 1]); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby"), "«End this game» -> the lobby")
    tv.wait_for_timeout(300)
    goto_id(tv, "seat-O")
    for _ in range(4):
        tv.keyboard.press("Enter"); tv.wait_for_timeout(120)
    check(tv.evaluate("() => Ut.cfg.O") == "hard", "OK four times on the O side: phone -> remote -> easy -> medium -> hard")
    check(wait(lambda: G()["seats"]["O"]["pid"] is None and G()["players"][B]["watch"]), "the second phone becomes a spectator")
    check(wait(lambda: re.search(T("Компьютер", "Computer"), pa.text())), "X's phone is told it plays the computer", pa.text())
    tvshot("09-lobby-ai")
    tv.evaluate("() => { Ut.AI_BUDGET = 120; }")
    goto_id(tv, "start"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and E()["first"] == "X"), "Start from the remote: the phone (X) opens")
    think_seen, undone = False, False
    for k in range(80):
        if G()["phase"] != "game" or E()["winner"]:
            break
        if not wait(lambda: (E()["turn"] == "X" and step() == "turn") or E()["winner"] or G()["phase"] != "game", 10):
            check(False, "the computer answers", (E()["turn"], step()))
            break
        if E()["winner"] or G()["phase"] != "game":
            break
        g = choose("random", "g2-%d" % k)
        if not phone_move("X", g, "double"):
            break
        if not think_seen and wait(lambda: tv.evaluate("() => !!Ut.party.thinking()"), 1):
            think_seen = True
            check(wait(lambda: tv.evaluate("() => !!document.querySelector('.ut-plate--o.is-think')"), 2) and re.search(T("думает", "thinking"), pa.kicker()), "the computer thinks: the TV and the phone say so")
            tvshot("10-ai-thinking", layout=False, pause=100)
        if k == 3 and not undone:
            wait(lambda: E()["turn"] == "X" and step() == "turn", 8)
            n0 = len(E()["moves"])
            pa.tap(T("Отменить ход", "Undo my move"))
            check(wait(lambda: len(E()["moves"]) == n0 - 2 and E()["turn"] == "X"), "undo against the computer: at once, both moves taken back", (n0, len(E()["moves"])))
            undone = True
    check(think_seen, "the computer's thinking was seen")
    check(wait(lambda: E()["winner"] is not None, 10), "the game against the computer ends")
    e = E()
    check(tv.evaluate("(m) => !!Ttt.replay('ultimate', {}, 'X', m)", e["moves"]), "every move of the computer was legal (the game replays)")
    check(e["winner"] == "O", "the hard computer beats random play", e["winner"])
    check(wait(lambda: screen(tv) == "final", 8) and re.search(T("Компьютер", "Computer"), tvtext(".ut-winner-name")), "the final screen: the computer won")
    check(not (tv.evaluate("() => TV.store.get('stats', {})").get("beatAi")), "no «win against the computer» counted")

    # ------------------------------------------------------------------ game 3: classic, the remote against a phone, a timer
    tv_press_id("lobby")
    check(wait(lambda: screen(tv) == "lobby"), "«Sides» on the final screen -> the lobby")
    tv.wait_for_timeout(300)
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "the game rules from the lobby")
    tv_press_id("mode")
    tv_press_id("timer")
    cfg = tv.evaluate("() => Ut.cfg")
    check(cfg["mode"] == "classic" and cfg["timer"] == 15, "classic 3 × 3 and a 15 s timer, set with the remote", cfg)
    tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    tv.wait_for_timeout(300)
    goto_id(tv, "seat-X"); tv.keyboard.press("Enter"); tv.wait_for_timeout(120)
    goto_id(tv, "seat-O"); tv.keyboard.press("Enter"); tv.wait_for_timeout(120)
    check(tv.evaluate("() => [Ut.cfg.X, Ut.cfg.O]") == ["remote", "phone"], "X on the remote, O a phone")
    check(wait(lambda: G()["players"][A]["watch"]), "the phone that played X now watches")
    pb.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: G()["seats"]["O"]["pid"] == B), "a spectator taps «I want to play» and takes the free side")
    check(wait(lambda: not tv.evaluate("() => TV.current().root.querySelector('[data-id=start]').hasAttribute('data-disabled')")), "Start is enabled")
    goto_id(tv, "start"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and E()["mode"] == "classic"), "a classic game")
    check(wait(lambda: step() == "turn" and fid(tv) == "board", 4), "the remote's turn: the focus on the board")
    check(tv.evaluate("() => !!document.querySelector('.ut-timer:not([hidden])')"), "the TV shows the move timer")
    tv.keyboard.press("ArrowRight"); tv.wait_for_timeout(80)
    cur = tv.evaluate("() => +TV.current().root.querySelector('.ut-c.is-cur').getAttribute('data-i')")
    tv.keyboard.press("Enter")
    check(wait(lambda: E()["moves"] == [cur]), "arrows + OK: the remote places X where the cursor is", (E()["moves"], cur))
    check(pb.wait_kind("target") and len(pb.allowed()) == 8, "the phone: a 3 × 3 board with the 8 free cells")
    r3 = pb.rect("#view .gd.ttt .gc")
    check(r3 and r3[2] >= 100, "classic cells on the phone are big (%.0f px)" % (r3[2] if r3 else 0))
    pb.page.screenshot(path=os.path.join(SHOTS, "p08-classic-timer.png"))
    c1 = json.loads(json.dumps(tv.evaluate("(p) => Ut.party.cur()[p]", B)))
    check(c1["timer"] and c1["timer"]["seconds"] == 15, "the phone's view has the 15 s timer", c1)
    tvshot("11-classic-remote")
    tv.wait_for_timeout(1300)
    spect.tap(T("Ого|Давай", "Wow|Come on"))
    tv.evaluate("() => Ut.party.changed()")
    c2 = tv.evaluate("(p) => Ut.party.cur()[p]", B)
    check(c2["id"] == c1["id"] and c2["timer"]["seconds"] == 15, "a repaint 1.3 s later sends nothing new: the same view id and its first 15 s (the hub counts from the first send)", (c1["id"], c2["id"], c2["timer"]))
    sec = pb.ev("() => { const t = document.getElementById('timer'); return t && !t.hidden ? t.querySelector('.sec').textContent : ''; }")
    check(re.match(r"^1[0-4]$", sec or ""), "the phone counts down from the hub's deadline (%s s left)" % sec)
    tv.evaluate("() => { const g = Ut.party.state(); g.endsAt = Date.now() - 1; Ut.party.tick(); }")
    check(wait(lambda: len(E()["moves"]) == 2 and E()["turn"] == "X"), "time ran out: the TV moves for the phone", E()["moves"])
    check(wait(lambda: re.search(T("Время вышло", "Time's up"), tv.evaluate("() => document.querySelector('.ut-ann').textContent"))), "the TV says the time ran out")
    # undo asked on the remote, agreed on the phone
    check(wait(lambda: fid(tv) == "board", 3), "the remote's turn again")
    tv.keyboard.press("ArrowDown"); tv.keyboard.press("ArrowDown"); tv.keyboard.press("ArrowDown"); tv.wait_for_timeout(100)
    check(goto_id(tv, "undo"), "off the board: «Undo move» on the TV", fid(tv))
    tv.keyboard.press("Enter")
    check(wait(lambda: (G().get("undo") or {}).get("by") == "X") and wait(lambda: re.search(T("просит отменить", "asks to undo"), pb.body())), "the remote asks; the phone is asked")
    pb.tap(T("Отменить его ход", "Take it back"))
    check(wait(lambda: E()["moves"] == [] and E()["turn"] == "X"), "the phone agrees: X's move (and the timer's move after it) taken back", E()["moves"])
    check(wait(lambda: fid(tv) == "board", 3), "the focus is back on the board")
    tv.keyboard.press("Enter")
    check(wait(lambda: len(E()["moves"]) == 1) and pb.wait_kind("target"), "the remote moves again; the phone's turn")
    c3 = tv.evaluate("(p) => Ut.party.cur()[p]", B)
    check(c3["id"] != c1["id"] and c3["timer"]["seconds"] == 15, "a new turn is a new view with a fresh countdown", (c1["id"], c3["id"]))
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and G()["paused"], "Back: the pause menu, paused")
    check(wait(lambda: pb.ev("() => !!document.querySelector('#view .gd.ttt.off')"), 4), "the pause locks the phone's board")
    c4 = tv.evaluate("(p) => Ut.party.cur()[p]", B)
    check(not c4.get("timer"), "no countdown on the phone while paused")
    tvshot("12-pause", layout=False)
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i = [k for k, t in enumerate(labels) if re.search(T("Исключить", "Remove"), t)]
    check(bool(i), "the pause menu can remove a player", labels)
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i[0])
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "kick"), "Remove a player")
    tv_press_id("k-0")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
    tv.keyboard.press("Enter")
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "the phone removed -> the remote wins", (G()["phase"], screen(tv)))
    check(E()["winner"] == "X", "X (the remote) is the winner")
    check(wait(lambda: pb.ev("() => !document.querySelector('#join').hidden")), "the removed phone is back at the join screen")
    tvshot("13-final-remote")

    # ------------------------------------------------------------------ game 4: infinite 3 × 3, phone against phone
    tv_press_id("lobby")
    check(wait(lambda: screen(tv) == "lobby"), "«Sides» -> the lobby")
    tv.wait_for_timeout(300)
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "the game rules")
    tv_press_id("mode")
    for _ in range(3):
        tv_press_id("timer")
    cfg = tv.evaluate("() => Ut.cfg")
    check(cfg["mode"] == "infinite" and cfg["timer"] == 0, "infinite 3 × 3, no timer", cfg)
    tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    tv.wait_for_timeout(300)
    goto_id(tv, "seat-X")
    for _ in range(4):
        tv.keyboard.press("Enter"); tv.wait_for_timeout(120)
    check(tv.evaluate("() => [Ut.cfg.X, Ut.cfg.O]") == ["phone", "phone"], "both sides phones again")
    pa.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: G()["seats"]["X"]["pid"] == A), "the first spectator takes X")
    spect.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: G()["seats"]["O"]["pid"] == C), "the second takes O")
    check(wait(lambda: not tv.evaluate("() => TV.current().root.querySelector('[data-id=start]').hasAttribute('data-disabled')")), "Start is enabled")
    goto_id(tv, "start"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and E().get("inf") and E()["mode"] == "classic"), "an infinite 3 × 3 game")
    pc = spect
    seq = [5, 3, 1, 4, 2, 0, 8, 7, 5]         # X 5 1 2, O 3 4 0; X's 4th takes 5 off, O's 4th 3, X's 5th wins 2 5 8
    for k, g in enumerate(seq[:6]):
        check(phone_move("X" if k % 2 == 0 else "O", g, "double" if k % 2 else "place"), "move %d" % (k + 1))
    check(pa.wait_kind("target") and wait(lambda: pa.ev("() => { const c = document.querySelector(\"#view .gd.ttt .gc[data-i='5']\"); return !!c && c.classList.contains('is-fade'); }"), 4),
          "X has 3 marks: its oldest (c2) blinks, faded, on X's phone")
    check(pa.ev("() => document.querySelectorAll('#view .gd.ttt .gc.is-fade').length") == 1 and pa.ev("() => document.querySelector(\"#view .gd.ttt .gc[data-i='3']\").classList.contains('is-fade2')"),
          "... only that one; O's oldest (a2) is a little faded")
    check(re.search(T("исчезнет", "vanishes"), pa.body()), "X's phone says the blinking mark vanishes with the move", pa.body()[:200])
    check(tv.evaluate("() => TV.current().root.querySelector('.ut-c[data-i=\"5\"]').classList.contains('is-fade')"), "the TV frames it too")
    pa.page.screenshot(path=os.path.join(SHOTS, "p09-infinite-fade.png"))
    tvshot("14-infinite", pause=300)
    check(phone_move("X", 8, "place") and E()["cells"][5] == "." and E()["q"]["X"][0] == [1, 2, 8], "X's 4th mark: c2 is taken off, X keeps b1 c1 c3")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelector('.ut-c[data-i=\"5\"] > i').classList.contains('is-gone')"), 3), "the TV fades the vanished mark out")
    check(pc.wait_kind("target") and pc.ev("() => !!document.querySelector(\"#view .gd.ttt .gc[data-i='5'].g-x\")"), "O's phone shows it fading out, and O's oldest (a2) now blinks")
    check(pc.ev("() => document.querySelector(\"#view .gd.ttt .gc[data-i='3']\").classList.contains('is-fade')"), "... (O's a2 framed on O's phone)")
    pc.page.screenshot(path=os.path.join(SHOTS, "p10-infinite-gone.png"))
    check(phone_move("O", 7, "double") and E()["cells"][3] == ".", "O's 4th mark takes a2 off")
    check(phone_move("X", 5, "place") and E()["winner"] == "X" and E()["line"] == [2, 5, 8], "X plays c2 again: c1 c2 c3 — three in a row (b1 went with this move)")
    check(wait(lambda: screen(tv) == "final", 8) and re.search(NAMES[0], tvtext(".ut-winner-name")), "the final screen: X wins")
    check(wait(lambda: pa.kind() == "msg" and re.search(T("Победа", "You won"), pa.kicker())), "X's phone: «You won!»")
    tv_press_id("menu")
    check(wait(lambda: screen(tv) == "home"), "Menu on the final screen -> home")
    st = tv.evaluate("() => TV.store.get('stats', {})")
    check(st.get("games") == 4 and st.get("moves", 0) >= 25 and st.get("boards", 0) >= 3, "the home statistics count games, moves and boards won", st)
    browser.close()


if __name__ == "__main__":
    main()
