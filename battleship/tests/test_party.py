#!/usr/bin/env python3
"""«Морской бой» end to end: a real hub on 127.0.0.1:8992 (en) / 8993 (ru) with a temporary state (BATTLESHIP_HUB=cs
runs the C# hub of the .tpk shell instead, BATTLESHIP_HUB=lg the LG service hub), the TV page over HTTP as in the
shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch). The test reads the fleets from the TV's JS
state to know where to fire (the same code paths run; only the targets are chosen).

  Game 1 · 2 players + a spectator (the third phone), a host on a phone
    lobby: QR, the third phone becomes a spectator by itself, a phone becomes the host, changes a rule and starts ·
    placement: the TV shows only who is ready (the TV DOM does not depend on the fleets), one fleet placed by hand on
    the phone (pick, rotate, tap; a touching ship refused; tap a selected ship to turn it; drag a ship), «Ready»,
    «Change my fleet» and ready again, the other fleet «Random» · the battle: the board fits a 390 px phone, aim and
    «Fire!», a miss (the turn passes), a hit (fire again), a ship sunk (the water around it marked, on the TV and
    the phone), a cell that was already shot refused on the phone, the TV's shell / splash / explosion / sinking and
    the caption «Miss / Hit / Sunk», the off-turn phone with the last shot, a spectator reaction, a phone reload and
    a TV restart mid-battle · the last ship -> the final screen with accuracy and the evening's score · «Rematch»
    from a phone -> the same two place again, the loser fires first
  Game 2 · settings from the TV remote (hit — fire again off, a 20 s timer), «Place for everyone» from the remote,
    the timer on the TV and the phone, time runs out -> the TV fires for the player, a hit passes the turn, the pause
    menu locks the phone's target, a player removed from the TV menu -> the other wins, the menu from the final screen

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="battleship-hub-")
NAMES = T(["Аня", "Борис", "Вика"], ["Anna", "Ben", "Cara"])
CFG = {"gap": True, "again": True, "auto": True, "timer": 0}
# the fleet placed by hand on the first phone (no ships touching): 4-decker A1–D1 and so on
FLEET = [(0, 0, "h", 4), (0, 5, "h", 3), (2, 0, "v", 3), (2, 2, "h", 2), (2, 5, "h", 2), (2, 8, "v", 2),
         (5, 3, "h", 1), (7, 0, "h", 1), (7, 6, "h", 1), (9, 9, "h", 1)]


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
    check(0 < BIGGEST[0] < 16 * 1024, "every message from the TV to the hub fits the hubs' 16 KB view limit",
          "%d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    print("    biggest message from the TV: %d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    check(ART["grid"] > 20 and ART["sheet"] * 2 < ART["grid"], "the ship pictures go to a phone a few times; the other views send only their key",
          "%d of %d grid views carried the pictures" % (ART["sheet"], ART["grid"]))
    print("    grid views with the pictures: %d of %d" % (ART["sheet"], ART["grid"]))
    sys.exit(summary())


BIGGEST = [0, ""]
ART = {"grid": 0, "sheet": 0}


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
        if body and "/api/rooms/" in r.url and b'"type": "grid"' in body.replace(b'"type":"grid"', b'"type": "grid"'):
            ART["grid"] += 1
            if b'"sheet"' in body:
                ART["sheet"] += 1
    page.on("request", on_request)


BTN = "#view .opts .btn, #view .actions .btn, #view .gv-tools .btn, #view .gv-go .btn, #view .gv-side .btn, #view .nextbox .btn, #view .hostbox .btn"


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
          const m = /gv-(place|target|show)/.exec(v.className); if (m && v.querySelector('.gd')) return m[1];
          if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }""")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .kicker') || document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .gv-prompt .q') || document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def cells(self):
        """the characters of the big board as the phone shows them"""
        return self.ev("""() => Array.from(document.querySelectorAll('#view .gd.big .gc')).map(c => {
          const m = /c-(w|o|a|x|k|s)/.exec(c.className); return m ? {w: '.', o: 'o', a: '*', x: 'x', k: '#', s: 'S'}[m[1]] : '?'; }).join('')""")

    def mini(self):
        return self.ev("""() => Array.from(document.querySelectorAll('#view .gv-mini .gc')).map(c => {
          const m = /c-(w|o|a|x|k|s)/.exec(c.className); return m ? {w: '.', o: 'o', a: '*', x: 'x', k: '#', s: 'S'}[m[1]] : '?'; }).join('')""")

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
                self.page.locator("#view .gd.big .gc[data-i='%d']" % i).tap(timeout=3000)
                self.page.wait_for_timeout(pause)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping cell %d" % (self.name, i))
        return False

    def toast(self):
        return self.ev("() => { const t = document.getElementById('toast'); return t && /show/.test(t.className) ? t.textContent : ''; }")

    def placed(self):
        """the ships on the phone's placement board: the local state of the view"""
        return self.ev("""() => { const sel = Array.from(document.querySelectorAll('#view .gd.big .gc.c-s')).map(c => +c.getAttribute('data-i')); return sel; }""")

    def ships(self, sel="#view .gd.big"):
        """the ship pictures drawn over a board: [[grid-row, grid-column, sunk], …]"""
        return self.ev("""(s) => Array.from(document.querySelectorAll(s + ' .gs')).map(g => [g.style.gridRow, g.style.gridColumn, g.classList.contains('is-sunk')])""", sel)

    def art_bg(self, sel):
        return self.ev("(s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).backgroundImage.slice(0, 40) : ''; }", sel)

    def rect(self, sel):
        return self.ev("(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, r.bottom]; }", sel)


def cells_of(r, c, d, n):
    return [(r + (k if d == "v" else 0)) * 10 + c + (k if d == "h" else 0) for k in range(n)]


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.battleship.cfg')) localStorage.setItem('tv.battleship.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Bs.party.state()")

    def E():
        return TVp().evaluate("Bs.party.state().E")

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

    def wait_step(k, timeout=12):
        ok = wait(lambda: step() == k, timeout)
        if not ok:
            print("    waiting for step %s, now %s" % (k, step()))
        return ok

    def tvshot(name, layout=True, pause=400):
        t = TVp()
        shot(t, name, pause)
        if layout:
            o, s = overflow(t), small_text(t)
            check(not o and not s, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], s[:3]))
            clip = t.evaluate("""() => { const root = TV.current().root, bad = [];
              const h = root.querySelector('.tv-hints'); if (!h) return bad; const limit = h.getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || el.closest('.bs-fx') || (el.parentElement && el.parentElement.closest('.tv-scroll, .bs-clip'))) return; const r = el.getBoundingClientRect();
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

    def secret_ok(label):
        """the TV DOM must not depend on where the ships are: move every untouched ship cell, repaint, compare"""
        same = TVp().evaluate("""() => {
          const g = Bs.party.state(), E = g.E, root = TV.current().root;
          const clean = h => h.replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '').replace(/bs(Hull|Deck)\\d+/g, 'G');
          Bs.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify(E.fleet);
          Object.keys(E.fleet).forEach(p => { (E.fleet[p] || []).forEach(s => { if (!s.hit) { s.cells = s.cells.map(c => (c + 37) % 100); s.r = (s.r + 3) % 10; } }); });
          Bs.party.repaint(); const b = clean(root.innerHTML);
          E.fleet = JSON.parse(saved); Bs.party.repaint();
          return a === b;
        }""")
        check(same, "secrecy %s: the TV screen is the same wherever the ships are" % label)

    def phone_of(p):
        return phones[name_of(p)]

    def skip_shot():
        """wait until the shot's animation is over and the next turn (or the final) has come"""
        return wait(lambda: step() != "shot" or G()["phase"] == "end", 12)

    def fire(p, i, how="button"):
        ph = phone_of(p)
        if not ph.wait_kind("target", 10):
            check(False, "phone %s: the target view to fire at %d" % (ph.name, i), (ph.kind(), step()))
            return False
        ph.cell(i)
        if how == "double":
            ph.cell(i)
        else:
            ph.tap(T("Огонь", "Fire"))
        ok = wait(lambda: step() == "shot" and G()["step"]["r"]["i"] == i, 6)
        if not ok:
            check(False, "phone %s: the shot at %d reached the TV" % (ph.name, i), step())
        return ok

    def ship_cells(p):
        return [c for s in E()["fleet"][p] for c in s["cells"]]

    def water(p):
        occ = set(ship_cells(p))
        m = E()["marks"][p]
        return [i for i in range(100) if i not in occ and m[i] == "."]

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
    check(tv.evaluate("() => !!TV.current().root.querySelector('.bs-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
        wait(lambda: n in [p["name"] for p in G()["players"].values()])
    check(wait(lambda: len(G()["players"]) == 3), "3 phones joined", len(G()["players"]))
    spect = phones[NAMES[2]]
    check(wait(lambda: G()["players"][pid(NAMES[2])].get("watch")), "the third phone becomes a spectator by itself (2 players at most)")
    check(spect.wait_kind("choice") and re.search(T("зритель", "spectator"), spect.kicker(), re.I), "the spectator's phone says so", spect.kicker())
    host = phones[NAMES[0]]
    host.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Bs.party.role().id()") == pid(NAMES[0])), "a phone becomes the host")
    check(wait(lambda: host.kind() == "choice" and re.search(T("ведущий", "host"), host.kicker(), re.I)), "the host's phone: the rules and «Start»", host.kicker())
    host.page.screenshot(path=os.path.join(SHOTS, "p01-host-lobby.png"))
    host.tap(T("Попал — ещё: вкл", "Hit — again: on"))
    check(wait(lambda: tv.evaluate("() => Bs.cfg.again") is False), "the host changes a rule from the phone (hit — fire again off)")
    host.tap(T("Попал — ещё: выкл", "Hit — again: off"))
    check(wait(lambda: tv.evaluate("() => Bs.cfg.again") is True), "... and back on")
    tv.wait_for_timeout(400)
    duel = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bs-duel-name')).map(e => e.textContent)")
    check(len(duel) == 2 and NAMES[0] in duel[0] and NAMES[1] in duel[1], "the lobby shows the two players face to face", duel)
    tvshot("02-lobby")
    explore(tv, "lobby")
    host.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "place"), "the host starts the game from the phone -> the placement")
    e = E()
    A, B = pid(NAMES[0]), pid(NAMES[1])
    check(sorted(e["seats"]) == sorted([A, B]) and pid(NAMES[2]) not in e["seats"], "two seats, the spectator has none")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.bs-pcard').length") == 2 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.bs-pcard.is-ready').length") == 0, "the TV: two players placing, nobody ready")
    tvshot("03-place")

    # ------------------------------------------------------------------ placement by hand on the first phone
    pa, pb = phones[NAMES[0]], phones[NAMES[1]]
    check(pa.wait_kind("place") and pb.wait_kind("place"), "both phones get the placement board")
    r = pa.rect("#view .gd.big .gc")
    check(r and r[2] >= 33, "phone board cells are big enough for a 390 px phone (%.1f px)" % (r[2] if r else 0))
    go = pa.rect("#view .gv-go .btn")
    check(go and go[4] <= pa.ev("() => innerHeight") + 1, "the placement fits the phone screen without scrolling", go)
    pa.page.screenshot(path=os.path.join(SHOTS, "p02-place-empty.png"))
    check(pa.ev("() => !!document.querySelector('#view .gd.big.art') && document.querySelectorAll('#view .gv-tray .gt .gti').length === 4"),
          "the placement board and the ships to place are drawn with the ship pictures")
    check(pa.ev("() => /^data:image\\/svg/.test((JSON.parse(localStorage.getItem('party:art:bs-1.1.0')) || {}).sheet || '')"), "the phone keeps the pictures under their key")
    cur_dir = "h"
    for k, (rr, cc, d, n) in enumerate(FLEET):
        if d != cur_dir:
            pa.tap(T("Повернуть", "Rotate"))
            cur_dir = d
        if k == 3:
            # a try that breaks the no-touching rule: the 2-decker right under the 4-decker (A2–B2)
            before = pa.placed()
            pa.cell(10, 60)
            t = wait(lambda: pa.toast(), 2)
            check(pa.placed() == before and re.search(T("касаться", "touch"), t or ""), "a ship touching another is refused, with a toast", t)
            pa.page.wait_for_timeout(400)
        pa.cell(rr * 10 + cc)
        want = sorted(x for s in FLEET[:k + 1] for x in cells_of(*s))
        if not wait(lambda: sorted(pa.placed()) == want, 3):
            check(False, "ship %d placed where tapped" % k, (sorted(pa.placed()), want))
            break
        if k == 1:
            pa.page.screenshot(path=os.path.join(SHOTS, "p03-place-two.png"))
    check(sorted(pa.placed()) == sorted(x for s in FLEET for x in cells_of(*s)), "the whole fleet placed by taps (pick, rotate, tap)")
    want = sorted(["%d / span %d|%d / span %d" % (rr + 2, n if d == "v" else 1, cc + 2, 1 if d == "v" else n) for rr, cc, d, n in FLEET])
    got = sorted("%s|%s" % (g[0], g[1]) for g in pa.ships())
    check(got == want, "each placed ship is one picture over its cells, turned for the ships going down", (got[:3], want[:3]))
    # tap the 1-decker at К10 twice: select, then turn (a 1-decker turns in place), then drag it to Ж10 (cell 96)
    pa.cell(99)
    check(pa.ev("() => document.querySelector(\"#view .gd.big .gc[data-i='99']\").className.indexOf('is-sel') >= 0"), "tapping a placed ship selects it")
    box = pa.rect("#view .gd.big .gc[data-i='99']")
    tgt = pa.rect("#view .gd.big .gc[data-i='94']")
    pa.page.mouse.move(box[0] + box[2] / 2, box[1] + box[3] / 2)
    pa.page.mouse.down()
    for s in range(1, 7):
        pa.page.mouse.move(box[0] + box[2] / 2 + (tgt[0] - box[0]) * s / 6, box[1] + box[3] / 2, steps=2)
    ghost = pa.ev("() => document.querySelectorAll('#view .gd.big .gc.gh-ok').length")
    pa.page.mouse.up()
    pa.page.wait_for_timeout(500)                       # a tap right after a drop is ignored (the drop's own click)
    moved = sorted(pa.placed())
    check(ghost == 1 and 94 in moved and 99 not in moved, "dragging a ship shows where it goes and moves it (К10 -> Д10)", (ghost, moved[-3:]))
    # the 3-decker at Е1–З1: tap to select, tap again to turn it -> Е1–Е3 runs into Е3–Ж3: refused
    pa.cell(5); pa.cell(5, 60)
    t = wait(lambda: pa.toast(), 2)
    check(re.search(T("касаться|уже стоит", "touch|already"), t or "") and 15 not in pa.placed(), "turning a ship where it doesn't fit is refused", t)
    pa.page.wait_for_timeout(300)
    pa.page.screenshot(path=os.path.join(SHOTS, "p04-place-full.png"))
    secret_ok("placement, nobody ready")
    pa.tap(T("Готов", "Ready"))
    check(wait(lambda: E()["fleet"].get(A) is not None), "«Ready!»: the TV takes the fleet")
    fa = sorted(c for s in E()["fleet"][A] for c in s["cells"])
    check(fa == sorted(moved), "the TV has exactly the fleet placed on the phone")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.bs-pcard.is-ready').length") == 1), "the TV shows one player ready")
    check(pa.wait_kind("show") and "S" in pa.cells(), "the ready phone shows its own fleet while waiting")
    check(re.search(NAMES[1], pa.text()), "... and who it is waiting for", pa.text())
    secret_ok("placement, one ready")
    tvshot("04-place-ready")
    # change my fleet: back to the placement with the fleet kept
    pa.tap(T("Изменить", "Change my fleet"))
    check(wait(lambda: E()["fleet"].get(A) is None) and pa.wait_kind("place"), "«Change my fleet» takes «ready» back")
    check(wait(lambda: sorted(pa.placed()) == sorted(moved), 4), "the placement comes back with the same fleet")
    pa.tap(T("Готов", "Ready"))
    check(wait(lambda: E()["fleet"].get(A) is not None), "ready again")
    go = pb.rect("#view .gv-go .btn")
    check(go and go[4] <= pb.ev("() => innerHeight") + 1 and re.search(NAMES[0], pb.kicker()), "the other phone says who is ready, and still fits", (go, pb.kicker()))
    pb.tap(T("Случайно", "Random"))
    check(wait(lambda: len(pb.placed()) == 20, 3), "«Random» places all 10 ships (20 cells)")
    pb.page.screenshot(path=os.path.join(SHOTS, "p05-random.png"))
    pb.tap(T("Готов", "Ready"))
    check(wait_step("start", 5), "both fleets ready -> «To battle!»")
    tv.wait_for_timeout(300)
    check(re.search(T("В бой", "To battle"), tvtext(".bs-mid")), "the TV says «To battle!»")
    tvshot("05-start")
    check(wait_step("turn", 5), "then the first turn")
    first = E()["first"]
    check(E()["turn"] == first, "the first shooter has the turn", (E()["turn"], first))

    # ------------------------------------------------------------------ the battle
    p1, p2 = first, (B if first == A else A)
    ph1, ph2 = phone_of(p1), phone_of(p2)
    check(ph1.wait_kind("target"), "the shooter's phone: the enemy sea to fire at")
    check(ph2.wait_kind("show") and "S" in ph2.cells(), "the other phone: its own fleet")
    check("S" not in ph1.cells() and "S" in ph1.mini(), "the target board shows no ships; the mini board is the player's own fleet")
    r = ph1.rect("#view .gd.big .gc")
    fr = ph1.rect("#view .gv-side .btn.fire")
    check(r and r[2] >= 33 and fr and fr[4] <= ph1.ev("() => innerHeight") + 1, "the target board and «Fire!» fit a 390 px phone", (r, fr))
    secret_ok("battle, the first turn")
    tvshot("06-turn")
    # a miss
    w1 = water(p2)[0]
    ph1.cell(w1)
    check(ph1.ev("() => !!document.querySelector('#view .gd.big .gc.is-aim')") and re.search(S_COORD(w1), " ".join(ph1.buttons())), "tapping a cell aims at it; «Fire!» names the cell", ph1.buttons())
    ph1.page.screenshot(path=os.path.join(SHOTS, "p06-aim.png"))
    ph1.tap(T("Огонь", "Fire"))
    check(wait_step("shot", 5), "«Fire!» -> the shot")
    tv.wait_for_timeout(350)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.bs-shell')"), "the TV: the shell is in the air")
    tvshot("07-flight", layout=False, pause=50)
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bs-splash')"), 3), "the TV: a splash at the cell")
    check(re.search(T("Мимо", "Miss"), tvtext(".bs-caption")), "the caption: «Miss»", tvtext(".bs-caption"))
    tvshot("08-miss", layout=False, pause=200)
    check(skip_shot() and E()["turn"] == p2 and E()["marks"][p2][w1] == "o", "a miss: the turn passes")
    check(ph2.wait_kind("target"), "now the other phone fires")
    check(wait(lambda: ph1.kind() == "show" and ph1.mini()[w1] == "o", 5), "the first phone: its own fleet big, its miss on the mini board")
    # the second player: a hit, then a cell already shot, then a whole small ship
    ships = sorted(E()["fleet"][p1], key=lambda s: -s["n"])
    big = ships[0]["cells"]
    fire(p2, big[0], how="double")
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bs-boom')"), 3), "the TV: an explosion")
    check(re.search(T("Ранил", "Hit"), tvtext(".bs-caption")), "the caption: «Hit!»", tvtext(".bs-caption"))
    tvshot("09-hit", layout=False, pause=300)
    check(skip_shot() and E()["turn"] == p2 and E()["marks"][p1][big[0]] == "x", "a hit (double tap fires too): the same player fires again")
    check(wait(lambda: ph1.kind() == "show" and ph1.cells()[big[0]] == "x", 5), "the hit player's phone shows the damage on its fleet")
    check(re.search(S_COORD(big[0]), ph1.text()), "... and the last shot's cell", ph1.text())
    check(len(ph1.ships()) == 10 and "data:image/svg" in ph1.art_bg("#view .gd.big .gc[data-i='%d'] i" % big[0]),
          "the phone draws its own fleet as ships, and fire in the hit cell", (len(ph1.ships()), ph1.art_bg("#view .gd.big .gc[data-i='%d'] i" % big[0])))
    check(len(ph1.ships("#view .gv-mini .gd")) == 0 and len(ph2.ships("#view .gv-mini .gd")) == 10, "the small boards: no ships on the enemy sea, the own fleet as ships")
    ph1.page.screenshot(path=os.path.join(SHOTS, "p07-under-fire.png"))
    check(ph2.wait_kind("target"), "fire again: the target view")
    ph2.page.screenshot(path=os.path.join(SHOTS, "p08-fire-again.png"))
    check(re.search(T("стреляй ещё", "fire again"), ph2.kicker(), re.I), "the phone says «fire again»", ph2.kicker())
    ph2.cell(big[0], 60)
    t = wait(lambda: ph2.toast(), 2)
    check(re.search(T("уже стреляли", "Already"), t or "") and step() == "turn", "a cell already shot can't be fired at", t)
    tv.wait_for_timeout(300)
    check(tv.evaluate("(i) => TV.current().root.querySelector('[data-board] .bs-cell.is-last') !== null", big[0]), "the TV rings the last shot")
    tvshot("10-burning")
    one = [s for s in E()["fleet"][p1] if s["n"] == 1][0]["cells"][0]
    fire(p2, one)
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bs-wreck')"), 3), "a sinking: the ship goes down on the TV")
    check(re.search(T("Убил", "Sunk"), tvtext(".bs-caption")), "the caption: «Sunk!»", tvtext(".bs-caption"))
    tvshot("11-sunk", layout=False, pause=300)
    check(skip_shot(), "the sinking plays out")
    m = E()["marks"][p1]
    around = [j for j in range(100) if m[j] == "*"]
    check(m[one] == "#" and len(around) >= 3, "the sunk ship is «#», the water around it marked", len(around))
    tv.wait_for_timeout(300)
    nA = tv.evaluate("(p) => TV.current().root.querySelectorAll('[data-board=\"' + p + '\"] .bs-cell.is-a').length", p1)
    check(nA == len(around) and tv.evaluate("(p) => TV.current().root.querySelectorAll('[data-board=\"' + p + '\"] .bs-cell.is-k').length", p1) == 1, "the TV marks them too", nA)
    check(wait(lambda: ph2.kind() == "target" and ph2.cells().count("*") == len(around), 5), "so does the shooter's phone")
    check([g[2] for g in ph2.ships()] == [True], "the shooter's phone shows the sunk ship (only that one) as a wreck", ph2.ships())
    check(tv.evaluate("(p) => TV.current().root.querySelectorAll('[data-board=\"' + p + '\"] .bs-hull.is-wreck').length", p1) == 1, "the TV leaves a wreck where the ship went down")
    check(tv.evaluate("(p) => TV.current().root.querySelectorAll('[data-seat=\"' + p + '\"] .bs-bar.is-sunk').length", p1) == 1, "the TV's counter: one ship sunk")
    # a spectator reaction floats on the TV
    spect.tap(T("Бабах", "Boom"))
    check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.bs-react').length") >= 1, 4), "a spectator's reaction floats on the TV")
    check(NAMES[2] in tv.evaluate("() => (document.querySelector('.bs-react') || {}).textContent || ''"), "... with the spectator's name")
    # a phone reload mid-turn
    ph2.reopen(code)
    check(ph2.wait_kind("target", 10), "a reloaded phone gets its target board back")
    # a TV restart mid-battle: a new TV page opens, then the old one closes
    before = E()
    tv.wait_for_timeout(600)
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
    check(wait(lambda: screen(tv) == "game" and step() == "turn", 10), "the battle resumes on the same turn")
    check(E()["marks"] == before["marks"] and E()["turn"] == before["turn"], "... with the same seas and the same shooter")
    tv.wait_for_timeout(400)

    # ------------------------------------------------------------------ to the end: p2 sinks everything
    wrecks_shot = False
    for _ in range(40):
        if G()["phase"] == "end":
            break
        if step() != "turn":
            wait(lambda: step() == "turn" or G()["phase"] == "end", 8)
            continue
        who = E()["turn"]
        if wrecks_shot is False and sum(1 for sh in E()["fleet"][p1] if sh["hit"] >= sh["n"]) >= 6:
            wrecks_shot = True
            tv.wait_for_timeout(300)
            check(tv.evaluate("(p) => TV.current().root.querySelectorAll('[data-board=\"' + p + '\"] .bs-hull.is-wreck').length", p1) >= 6, "every sunk ship stays on the TV as a wreck")
            tvshot("11b-wrecks")
        target = S_other(E(), who)
        if who == p1:
            c = water(target)[0]
        else:
            mk = E()["marks"][p1]
            left = [x for x in ship_cells(p1) if mk[x] == "."]
            c = left[0]
        if not fire(who, c):
            break
        if wrecks_shot == True and who == p2:
            wrecks_shot = "done"
            if wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.bs-boom')"), 3):
                tvshot("11c-late-hit", layout=False, pause=260)
            skip_shot()
            continue
        tv.wait_for_timeout(150)
        if fid(tv) == "next":
            tv.keyboard.press("Enter")                  # the remote skips the animation
        skip_shot()
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 10), "the last ship sunk -> the final screen", (G()["phase"], screen(tv)))
    w = E()["winner"]
    check(w == p2 and G()["wins"].get(w) == 1, "the winner gets a win in the evening's score", G()["wins"])
    check(name_of(w) in tvtext(".bs-winner-name"), "the final screen names the winner")
    rows = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bs-frow:not(.bs-frow--head)')).map(r => r.textContent)")
    st = E()["stat"][w]
    check(len(rows) == 2 and re.search(r"%d / %d" % (st["hits"], st["shots"]), rows[0]) and ("%d%%" % round(100 * st["hits"] / st["shots"])) in rows[0], "the score table: hits / shots and accuracy", rows)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.bs-final-fleet .bs-cell.is-s').length") > 0, "the winner's surviving ships are shown after the battle")
    tvshot("12-final")
    perf_post_check(tv, "battleship", "1.2.0", NAMES)
    explore(tv, "final")
    check(wait(lambda: phone_of(w).kind() == "msg" and re.search(T("Победа", "You won"), phone_of(w).kicker())), "the winner's phone: victory")
    check(re.search(T("точность", "accuracy"), phone_of(w).text()), "... with the accuracy", phone_of(w).text())
    check(wait(lambda: phone_of(p1).kind() == "msg" and re.search(T("потоплен", "sunk"), phone_of(p1).kicker())), "the loser's phone: the fleet is sunk")
    phone_of(w).page.screenshot(path=os.path.join(SHOTS, "p09-final.png"))
    check(not any(re.search(T("Реванш", "Rematch"), b) for b in spect.buttons()), "the spectator gets no vote")
    phone_of(p1).tap(T("Реванш", "Rematch"))
    check(wait(lambda: screen(tv) == "game" and step() == "place" and G()["games"] == 2), "«Rematch» from a phone -> the same two place again")
    check(sorted(E()["seats"]) == sorted([A, B]) and E()["first"] == p1, "the loser of the last game fires first", E()["first"])

    # ------------------------------------------------------------------ game 2: settings from the remote
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back during the placement: the pause menu")
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i = [k for k, t in enumerate(labels) if re.search(T("Закончить", "End this game"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i[0])
    tv.keyboard.press("Enter")
    wait(lambda: tv.evaluate("() => document.querySelectorAll('.tv-dialog').length") >= 1)
    tv.wait_for_timeout(200)
    tv.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog .tv-btn')); TV.focus(b[b.length - 1]); }")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby"), "«End this game» -> back to the lobby")
    tv.wait_for_timeout(300)
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "the game rules from the lobby")
    for row, presses in (("again", 1), ("timer", 1)):
        for _ in range(presses):
            tv_press_id(row)
    cfg = tv.evaluate("() => Bs.cfg")
    check(cfg["again"] is False and cfg["timer"] == 20 and cfg["gap"] is True, "hit — fire again off, a 20 s timer — set with the remote", cfg)
    tvshot("13-options")
    tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    tv.wait_for_timeout(300)
    check(fid(tv) == "start" or goto_id(tv, "start"), "«Start» can be reached")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and step() == "place"), "OK on Start -> the placement")
    tv.wait_for_timeout(300)
    check(fid(tv) == "auto", "«Place for everyone» has the focus", fid(tv))
    tv.keyboard.press("Enter")
    check(wait_step("start", 5) and all(E()["fleet"][p] for p in E()["seats"]), "the remote places both fleets -> «To battle!»")
    check(wait(lambda: re.search(T("расставил", "placed"), tv.evaluate("() => document.querySelector('.bs-ann').textContent"))), "the TV says it placed the fleets")
    check(wait(lambda: phones[NAMES[0]].kind() in ("msg", "show") and phones[NAMES[1]].kind() in ("msg", "show"), 5), "the phones leave the placement")
    tv.keyboard.press("Enter")                          # «Next» skips the banner
    check(wait_step("turn", 3), "«Next» on the remote skips «To battle!»")
    a = E()["turn"]
    pa2 = phone_of(a)
    check(pa2.wait_kind("target"), "the target board")
    check(tv.evaluate("() => !!TV.current().root.querySelector('.bs-timer')"), "the TV shows the shot timer")
    view = json.loads(tv.evaluate("(p) => Bs.party.cur()[p].key", a))
    check(view.get("timer", {}).get("seconds") == 20, "the phone's view has the 20 s timer", view.get("timer"))
    tvshot("14-timer")
    tv.evaluate("() => { const g = Bs.party.state(); g.endsAt = Date.now() - 1; Bs.party.tick(); }")
    check(wait(lambda: E()["moves"] == 1 and E()["log"][-1]["by"] == a), "time ran out -> the TV fires for the player", E()["log"][-1:])
    check(wait(lambda: re.search(T("Время вышло", "Time's up"), tv.evaluate("() => document.querySelector('.bs-ann').textContent"))), "the TV says the time ran out")
    skip_shot()
    b2 = E()["turn"]
    check(b2 != a, "the turn passes")
    hit = [x for x in ship_cells(S_other(E(), b2)) if E()["marks"][S_other(E(), b2)][x] == "."][0]
    fire(b2, hit)
    skip_shot()
    check(E()["last"]["res"] in ("hit", "sunk") and E()["turn"] != b2, "hit — fire again off: a hit passes the turn too")
    wait_step("turn", 5)
    c2 = E()["turn"]
    check(phone_of(c2).wait_kind("target"), "the next shooter's board")
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and G()["paused"], "Back on the battle: the pause menu, paused")
    check(wait(lambda: phone_of(c2).ev("() => !!document.querySelector('#view .gd.big.off')"), 4), "the pause locks the phone's target board")
    tvshot("15-pause", layout=False)
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i = [k for k, t in enumerate(labels) if re.search(T("Исключить", "Remove"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i[0])
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "kick"), "Remove a player")
    tvshot("16-kick")
    kicked = E()["seats"][0]
    tv_press_id("k-0")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
    tv.keyboard.press("Enter")
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "a player removed -> the other one wins", (G()["phase"], screen(tv)))
    check(E()["winner"] == E()["seats"][1], "the remaining player is the winner")
    check(wait(lambda: phones[name_of(kicked)].ev("() => !document.querySelector('#join').hidden")), "the removed phone is back at the join screen")
    # the grid view without pictures is drawn as before; with a kept key it finds them; with an unknown key it falls back
    winner = E()["winner"]
    wp = phone_of(winner)
    base = {"type": "grid", "mode": "show", "own": True, "cells": "SSSS" + "." * 96, "ships": ["00h4"]}
    def api(extra, n):
        v = dict(base, id="api-%d" % n, title="API %d" % n, **extra)
        tv.evaluate("(a) => Bs.party.room().send(a[0], a[1])", [winner, v])
        return wait(lambda: wp.kicker() == "API %d" % n, 6)
    check(api({}, 1) and wp.ev("() => !document.querySelector('#view .gd.big.art') && !document.querySelector('#view .gs') && /gradient/.test(getComputedStyle(document.querySelector('#view .gc.c-s')).backgroundImage)"),
          "grid API: without art the board is drawn as in 1.7.0 (grey ship cells, no pictures)")
    check(api({"art": "bs-1.1.0"}, 2) and wp.ev("() => !!document.querySelector('#view .gd.big.art') && document.querySelectorAll('#view .gs').length === 1"), "grid API: art given by a kept key draws the ship")
    check(api({"art": "nobody-knows"}, 3) and wp.ev("() => !document.querySelector('#view .gd.big.art') && !document.querySelector('#view .gs')"), "grid API: an unknown key falls back to the plain board")
    check(api({"art": {"key": "x", "sheet": "javascript:alert(1)", "size": [1, 1], "ship": {}}}, 4) and wp.ev("() => !document.querySelector('#view .gd.big.art')"),
          "grid API: a sheet that isn't a data:image URI is ignored")
    tv_press_id("menu")
    check(wait(lambda: screen(tv) == "home"), "Menu on the final screen -> home")
    st = tv.evaluate("() => TV.store.get('stats', {})")
    check(st.get("games") == 2 and st.get("shots", 0) >= 20 and st.get("sunk", 0) >= 10, "the home statistics count games, shots and ships sunk", st)
    browser.close()


LETTERS = T("АБВГДЕЖЗИК", "ABCDEFGHIJ")


def S_COORD(i):
    return LETTERS[i % 10] + str(i // 10 + 1)


def S_other(e, p):
    return e["seats"][1] if e["seats"][0] == p else e["seats"][0]


if __name__ == "__main__":
    main()
