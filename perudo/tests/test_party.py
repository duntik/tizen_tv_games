#!/usr/bin/env python3
"""«Перудо» end to end: a real hub on 127.0.0.1:8990 (en) / 8991 (ru) with a temporary state (PERUDO_HUB=cs runs the
C# hub of the .tpk shell instead), the TV page over HTTP as in the shell, driven ONLY with the keyboard, emulated
phones (iPhone 13, touch). The test reads the rolled dice from the TV's JS state and sets them where a round must go
a known way (the same code paths run; only the dice are chosen).

  Game 1 · 3 players + a spectator, a host on a phone
    lobby: QR, a phone switches itself to spectator, a phone becomes the host, changes the dice to 3 and starts ·
    roll: cups shake, every phone shows its own dice and nobody else's, the TV DOM does not depend on the dice ·
    bids on the phone (ones not allowed to open, −1 at the minimum is off, +1, the minimums after a bid incl. ones
    halved) · a phone reload and a TV restart mid-turn · «I doubt it!» (wrong: the caller loses) with the reveal:
    cups up, every die shown, hits and jokers lit one by one, the count, the verdict, the phones' results, «Next»
    from the host's phone · «Spot on!» right: a die back · a player down to one die -> palifico (ones not wild, the
    face fixed on the phones) · spectator reactions on the TV · eliminations to the winner, the final screen with the
    evening's score · «Play again» from the phones
  Game 2 · 2 players, no host, ones not wild, no «Spot on!», a 30 s turn timer, settings from the TV remote
    the timer on the TV and the phone, time runs out -> a bid is made for the player · «Next» by the phones' majority
    · a player removed from the TV menu -> the other wins · the menu from the final screen

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="perudo-hub-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша"], ["Anna", "Ben", "Cara", "Dan"])
CFG = {"dice": 5, "wild": True, "palifico": True, "calza": True, "timer": 0}
FACE = T(["единицы", "двойки", "тройки", "четвёрки", "пятёрки", "шестёрки"], ["ones", "twos", "threes", "fours", "fives", "sixes"])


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
    sys.exit(summary())


BIGGEST = [0, ""]


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and len(body) > BIGGEST[0]:
            BIGGEST[0], BIGGEST[1] = len(body), r.url.rsplit("/", 1)[-1]
    page.on("request", on_request)


BTN = "#view .opts .btn, #view .hand-acts .btn, #view .actions .btn, #view .nextbox .btn, #view .hostbox .btn"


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

    def ev(self, js):
        return self.page.evaluate(js)

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('.hand')) return 'hand'; if (v.querySelector('.cardbox')) return 'card'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def word(self):
        """the dice on a card: the pip dice of the tray (phone page with `dice`), else the word"""
        return self.ev("() => { const d = document.querySelectorAll('#view .cardbox .pd-tray .pd-die'); if (d.length) return Array.from(d).map(x => x.getAttribute('data-v')).join(' '); const w = document.querySelector('#view .cardbox .word'); return w ? w.textContent : ''; }")

    def hand_dice(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .prompt .pd-mini .pd-die')).map(x => +x.getAttribute('data-v'))")

    def body(self):
        return self.ev("() => document.querySelector('#view').textContent")

    def buttons(self):
        return self.ev("() => Array.from(document.querySelectorAll('%s')).filter(b => !b.disabled).map(b => b.firstChild ? b.firstChild.textContent : b.textContent)" % BTN)

    def cards(self):
        return self.ev("""() => Array.from(document.querySelectorAll('#view .hand-card')).map(c => ({
            kicker: (c.querySelector('.hk') || {}).textContent || '', title: (c.querySelector('.ht') || {}).textContent || '',
            text: (c.querySelector('.hx') || {}).textContent || '', badge: (c.querySelector('.hb') || {}).textContent || '', cls: c.className,
            acts: Array.from(c.querySelectorAll('.ha .btn')).filter(b => !b.disabled).map(b => b.textContent),
            off: Array.from(c.querySelectorAll('.ha .btn')).filter(b => b.disabled).map(b => b.textContent) }))""")

    def tabs(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .hand-dots button')).map(b => b.textContent)")

    def card(self, face):
        for c in self.cards():
            if c["kicker"].lower().endswith(FACE[face - 1]):
                return c
        return None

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

    def tap_face(self, face, act_rx, timeout=8):
        """tap a button of the card of one face (scrolls the hand to it first, as a swipe would)"""
        ra = re.compile(act_rx)
        def find():
            for i, c in enumerate(self.cards()):
                if c["kicker"].lower().endswith(FACE[face - 1]) and any(ra.search(a) for a in c["acts"]):
                    return i + 1
            return None
        idx = wait(find, timeout)
        if not idx:
            check(False, "phone %s: the %s card with /%s/" % (self.name, FACE[face - 1], act_rx), self.cards())
            return False
        for attempt in range(4):
            try:
                if attempt:
                    idx = wait(find, 3)
                card = self.page.locator("#view .hand-card").nth(idx - 1)
                card.scroll_into_view_if_needed(timeout=2000)
                card.locator(".ha .btn:not(:disabled)").filter(has_text=ra).first.tap(timeout=2000)
                self.page.wait_for_timeout(250)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: tapping the %s card" % (self.name, FACE[face - 1]))
        return False


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.perudo.cfg')) localStorage.setItem('tv.perudo.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Pr.party.state()")

    def E():
        return TVp().evaluate("Pr.party.state().E")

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
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll'))) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def set_dice(by_pid):
        """choose the dice of this round (and so the counts) for the players given; the TV repaints and re-sends"""
        TVp().evaluate("""(d) => { const g = Pr.party.state(); Object.keys(d).forEach(p => { g.E.dice[p] = d[p].slice().sort(); g.E.count[p] = d[p].length; }); g.draft = {}; Pr.party.repaint(); }""", by_pid)
        TVp().wait_for_timeout(400)

    def skip_reveal():
        """wait until the reveal has played out (the verdict and «Next»)"""
        return wait(lambda: TVp().evaluate("() => { const s = Pr.party.state().step; return s && s.k === 'reveal' && (s.done || Date.now() - s.t0 >= s.doneAt); }"), 20)

    def seat_dice_shown():
        return TVp().evaluate("() => TV.current().root.querySelectorAll('.pr-dice-row .pr-die:not(.is-back)').length")

    def secret_ok(label):
        """the TV DOM must not depend on the dice outside the reveal: rotate every player's dice, repaint, compare"""
        same = TVp().evaluate("""() => {
          const g = Pr.party.state(), E = g.E, root = TV.current().root;
          const clean = h => h.replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '').replace(/pr(Cup|Rim|Sh)\\d+/g, 'G');
          Pr.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify(E.dice);
          Object.keys(E.dice).forEach(p => { E.dice[p] = E.dice[p].map(v => v % 6 + 1); });
          Pr.party.repaint(); const b = clean(root.innerHTML);
          E.dice = JSON.parse(saved); Pr.party.repaint();
          return a === b;
        }""")
        check(same, "secrecy %s: the TV screen is the same whatever the dice are" % label)

    def phone_of(p):
        return phones[name_of(p)]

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
    check(tv.evaluate("() => !!TV.current().root.querySelector('.pr-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 4), "4 phones joined", len(G()["players"]))
    spect = phones[NAMES[3]]
    spect.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[3])].get("watch")), "a phone switches itself to spectator")
    host = phones[NAMES[0]]
    host.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Pr.party.role().id()") == pid(NAMES[0])), "a phone becomes the host")
    check(wait(lambda: host.kind() == "choice" and re.search(T("ведущий", "host"), host.kicker(), re.I)), "the host's phone: the settings and «Start»", host.kicker())
    host.page.screenshot(path=os.path.join(SHOTS, "p01-host-lobby.png"))
    host.tap(T("Кости: 5", "Dice: 5"))
    check(wait(lambda: tv.evaluate("() => Pr.cfg.dice") == 6), "the host changes a setting from the phone (5 -> 6)")
    host.tap(T("Кости: 6", "Dice: 6"))
    check(wait(lambda: tv.evaluate("() => Pr.cfg.dice") == 3), "... and again (6 -> 3)")
    tv.wait_for_timeout(400)
    check(re.search(T("3 кости у каждого", "3 dice each"), tv.evaluate("() => TV.current().root.textContent")), "the TV lobby shows the new settings")
    tvshot("02-lobby")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-pchip.is-watch').length") == 1 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.pr-pchip.is-host').length") == 1, "the lobby marks the spectator and the host")
    explore(tv, "lobby")
    host.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "roll"), "the host starts the game from the phone -> the roll")
    e = E()
    check(len(e["seats"]) == 3 and pid(NAMES[3]) not in e["seats"] and all(e["count"][p] == 3 for p in e["seats"]), "3 players with 3 dice each, the spectator has no seat")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-cup.is-shaking').length") == 3, "the cups shake on the TV")
    tvshot("03-roll", pause=600)
    secret_ok("roll")
    check(seat_dice_shown() == 0, "no die face on the table while the cups are down")
    for p in e["seats"]:
        ph = phone_of(p)
        ok = wait(lambda: ph.kind() == "card" and ph.word().split() == [str(v) for v in E()["dice"][p]])
        check(ok, "phone %s shows its own dice" % name_of(p), (ph.kind(), ph.word(), E()["dice"][p]))
    calm = [p for p in e["seats"] if p != E()["turn"]][0]           # a phone that keeps its dice card when the turns start
    ph0 = phone_of(calm)
    check(ph0.ev("() => !!document.querySelector('#view .pd-tray .pd-cup svg')"), "the phone shows its dice in a tray with the cup")
    check(ph0.ev("() => document.querySelectorAll('#view .pd-tray .pd-die .pd-pips i.on, #view .pd-tray .pd-die .pd-pips i.star').length") ==
          sum(E()["dice"][calm]), "the phone dice are drawn with pips (a star on the one)")
    ph0.page.wait_for_timeout(1400)
    ph0.page.screenshot(path=os.path.join(SHOTS, "p02-dice.png"))
    ph0.page.tap("#view .pd-tray")
    check(wait(lambda: ph0.ev("() => /is-cover/.test(document.querySelector('#view .pd-tray').className)"), 3), "a tap hides the dice under the cup")
    ph0.page.wait_for_timeout(400)
    ph0.page.tap("#view .pd-tray")
    check(wait(lambda: ph0.ev("() => !/is-cover/.test(document.querySelector('#view .pd-tray').className)"), 3), "the next tap shows them again")
    check(spect.wait_kind("choice") and re.search(T("зритель", "spectator"), spect.kicker(), re.I), "the spectator's phone: reactions", spect.kicker())
    check(not re.search(r"\b[1-6]\s+[1-6]\s+[1-6]\b", spect.body()), "the spectator sees no dice")

    # ------------------------------------------------------------------ round 1: bids
    check(wait_step("turn", 6), "after the roll the first turn")
    t0 = E()["turn"]
    p0 = phone_of(t0)
    check(p0.wait_kind("hand"), "the player whose turn it is gets the bid builder")
    check(p0.hand_dice() == E()["dice"][t0], "the bid builder shows the player's own dice as pip dice", (p0.hand_dice(), E()["dice"][t0]))
    check(all(phone_of(p).kind() == "card" for p in E()["seats"] if p != t0), "the others keep seeing their dice")
    c1 = p0.card(1)
    check(c1 and not c1["acts"] and re.search(T("Нельзя", "Not allowed"), " ".join(c1["off"])), "the opening bid can't be on ones", c1)
    check(p0.tabs()[0] == "1★", "the ones tab is marked as wild", p0.tabs())
    c4 = p0.card(4)
    check(c4 and re.search(T("1 четвёрка", "1 four"), c4["title"]) and "−1" in c4["off"], "a face card starts at the minimum, «−1» is off there", c4)
    p0.page.screenshot(path=os.path.join(SHOTS, "p03-your-turn.png"))
    tvshot("04-turn")
    p0.tap_face(4, r"^\+1$")
    check(wait(lambda: re.search(T("2 четвёрки", "2 fours"), p0.card(4)["title"])), "+1 on the phone: 2 fours", p0.card(4))
    p0.tap_face(4, r"^\+1$")
    p0.tap_face(4, "^−1$")
    check(wait(lambda: re.search(T("2 четвёрки", "2 fours"), p0.card(4)["title"])), "+1 and −1", p0.card(4))
    check(p0.kind() == "hand", "the bid builder stays on the same card while adjusting")
    p0.tap_face(4, T("Ставлю", "Bid"))
    check(wait(lambda: E()["bid"] and E()["bid"]["q"] == 2 and E()["bid"]["f"] == 4), "the bid is made: 2 fours", E()["bid"])
    t1 = E()["turn"]
    check(t1 != t0 and t1 == E()["seats"][(E()["seats"].index(t0) + 1) % 3], "the turn moves to the next seat")
    check(wait(lambda: "2" in tv.evaluate("() => TV.current().root.querySelector('.pr-center').textContent")), "the TV shows the bid in the centre")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-hist-row').length") == 1, "the bid goes into the round's history")
    secret_ok("turn")
    p1 = phone_of(t1)
    check(p1.wait_kind("hand"), "the next player's bid builder")
    mins = {}
    for f in range(1, 7):
        c = p1.card(f)
        m = re.search(r"(\d+)\s*[–-]\s*(\d+)", c["text"] if c else "")
        mins[f] = int(m.group(1)) if m else None
    check(mins == {1: 1, 2: 3, 3: 3, 4: 3, 5: 2, 6: 2}, "the minimums after 2 fours: ones half (1), lower faces +1, higher faces the same", mins)
    check(any(re.search(T("Не верю", "I doubt it"), b) for b in p1.buttons()) and any(re.search(T("Точно", "Spot on"), b) for b in p1.buttons()), "«I doubt it!» and «Spot on!» are there after a bid", p1.buttons())
    p1.tap_face(5, T("Ставлю", "Bid"))
    check(wait(lambda: E()["bid"] and E()["bid"]["f"] == 5 and E()["bid"]["q"] == 2), "the second bid: 2 fives", E()["bid"])
    t2 = E()["turn"]
    # a phone reload mid-turn
    p2 = phone_of(t2)
    p2.reopen(code)
    check(p2.wait_kind("hand", 10), "a reloaded phone gets its bid builder back")
    # a TV restart mid-game: a new TV page opens, then the old one closes
    dice_before = E()["dice"]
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
    check(wait(lambda: screen(tv) == "game" and step() == "turn", 10), "the game resumes on the same turn")
    check(E()["dice"] == dice_before and E()["turn"] == t2, "... with the same dice and the same player to move")
    tv.wait_for_timeout(400)

    # ------------------------------------------------------------------ «I doubt it!» (wrong): the reveal
    s = E()["seats"]
    set_dice({t0: [5, 5, 1], t1: [2, 3, 4], t2: [6, 6, 6]})       # 2 fives bid, 3 there (5 5 + a joker)
    check(p2.wait_kind("hand"), "the caller's phone")
    p2.tap(T("Не верю", "I doubt it"))
    check(wait_step("reveal", 5), "«I doubt it!» -> the reveal")
    tv.wait_for_timeout(250)
    check(re.search(T("Не верю", "I doubt it"), tv.evaluate("() => TV.current().root.querySelector('.pr-center').textContent")), "the TV stamps «I doubt it!»")
    tvshot("05-call", pause=200)
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.pr-cup.is-lifted').length") == 3, 4), "all cups lift")
    check(wait(lambda: seat_dice_shown() == 9, 4), "every die on the table is shown", seat_dice_shown())
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-dice-row .pr-dslot .pr-dtum .pr-droll .pr-die.is-shown').length") == 9, "each die tumbles out of its cup (slot, tumble, spin)")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-dice-row .pr-die--1 .pr-pips .pr-star').length") == 1, "the one is drawn as a star")
    wait(lambda: tv.evaluate("() => { const s = Pr.party.state().step; return Date.now() - s.t0 > s.countAt + s.every * 1.6; }"), 8)
    tvshot("06-reveal", pause=100)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-dice-row .is-hit').length") == 3 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.pr-dice-row .is-joker').length") == 1, "3 hits are marked, one of them a joker")
    check(skip_reveal(), "the reveal plays out")
    tv.wait_for_timeout(300)
    check(tv.evaluate("() => TV.current().root.querySelector('.pr-count-n').textContent") == "3", "the count on the TV: 3")
    center = tv.evaluate("() => TV.current().root.querySelector('.pr-center').textContent")
    check(re.search(T("Ставка верна", "The bid holds"), center) and name_of(t2) in center, "the verdict: the bid holds, the caller loses a die", center)
    check(E()["count"][t2] == 2 and E()["count"][t0] == 3 and E()["count"][t1] == 3, "the caller has 2 dice now", E()["count"])
    tvshot("07-verdict")
    check(wait(lambda: phone_of(t2).kind() in ("msg", "choice") and re.search(T("Минус кость", "You lose a die"), phone_of(t2).kicker())), "the loser's phone says so (the host's with «Next round»)", phone_of(t2).kicker())
    check(wait(lambda: re.search(T("прав", "right"), phone_of(t1).kicker())), "the bidder's phone: you were right", phone_of(t1).kicker())
    phone_of(t2).page.screenshot(path=os.path.join(SHOTS, "p04-result.png"))
    check(wait(lambda: host.kind() == "choice" and any(re.search(T("Следующий раунд", "Next round"), b) for b in host.buttons())), "the host's phone: «Next round»", host.buttons())
    check(tv.evaluate("() => Pr.party.room().vote()") is None, "with a host online there is no phone vote")
    check(fid(tv) == "next", "the TV focuses «Next round» for the remote", fid(tv))
    host.tap(T("Следующий раунд", "Next round"))
    check(wait(lambda: step() == "roll" and E()["round"] == 2), "the host's «Next round» -> round 2")
    check(E()["start"] == t2 and all(len(E()["dice"][p]) == E()["count"][p] for p in E()["seats"]), "the loser starts round 2, everyone rolled their dice")

    # ------------------------------------------------------------------ «Spot on!» right: a die back
    check(wait_step("turn", 6), "round 2: the first turn")
    a, b = E()["turn"], None
    b = E()["seats"][(E()["seats"].index(a) + 1) % 3]
    c = [p for p in E()["seats"] if p not in (a, b)][0]
    set_dice({a: [6, 2, 3], b: [6, 1], c: [4, 4, 3]})             # sixes: 6 6 + a joker = 3
    phone_of(a).tap_face(6, r"^\+1$")
    phone_of(a).tap_face(6, r"^\+1$")
    check(wait(lambda: re.search(T("3 шестёрки", "3 sixes"), phone_of(a).card(6)["title"])), "3 sixes on the phone")
    phone_of(a).tap_face(6, T("Ставлю", "Bid"))
    check(wait(lambda: E()["bid"] and E()["bid"]["q"] == 3 and E()["bid"]["f"] == 6), "the bid: 3 sixes")
    phone_of(b).tap(T("Точно", "Spot on"))
    check(wait_step("reveal", 5), "«Spot on!» -> the reveal")
    check(re.search(T("Точно", "Spot on"), tv.evaluate("() => TV.current().root.querySelector('.pr-center').textContent")), "the TV stamps «Spot on!»")
    check(skip_reveal(), "the reveal plays out")
    tv.wait_for_timeout(300)
    check(E()["last"]["right"] and E()["count"][b] == 3, "exactly right: the caller gets a die back (2 -> 3)", E()["count"])
    check(tv.evaluate("() => !!TV.current().root.querySelector('.pr-delta.is-gain')"), "the TV shows +1 at the caller's seat")
    tvshot("08-calza")
    # the TV remote works too: «Next round» with OK
    check(fid(tv) == "next", "«Next round» has the focus")
    tv.keyboard.press("Enter")
    check(wait(lambda: step() == "roll" and E()["round"] == 3), "OK on the remote -> round 3")

    # ------------------------------------------------------------------ palifico
    check(wait_step("turn", 6), "round 3")
    a = E()["turn"]
    b = E()["seats"][(E()["seats"].index(a) + 1) % 3]
    c = [p for p in E()["seats"] if p not in (a, b)][0]
    set_dice({a: [4, 4, 4], b: [2, 3], c: [5, 6, 2]})
    phone_of(a).tap_face(4, T("Ставлю", "Bid"))                  # 1 four
    check(wait(lambda: E()["bid"] and E()["bid"]["f"] == 4), "a bids 1 four")
    phone_of(b).tap(T("Не верю", "I doubt it"))
    check(wait_step("reveal", 5) and skip_reveal(), "b doubts (wrongly)")
    check(E()["count"][b] == 1 and E()["palifico"] == b, "b is down to one die: the next round is palifico", (E()["count"], E()["palifico"]))
    tv.wait_for_timeout(300)
    check(re.search(T("палифико", "palifico"), tv.evaluate("() => TV.current().root.querySelector('.pr-center').textContent"), re.I), "the verdict announces palifico")
    host.tap(T("Следующий раунд", "Next round"))
    check(wait(lambda: step() == "roll" and E()["round"] == 4), "round 4")
    check(tv.evaluate("() => TV.current().root.querySelector('.pr-table').classList.contains('is-palifico')"), "the TV table turns red for palifico")
    check(wait_step("turn", 6) and E()["turn"] == b, "the palifico player starts")
    pb = phone_of(b)
    check(pb.wait_kind("hand") and re.search(T("палифико", "palifico"), pb.kicker(), re.I), "the phone says palifico", pb.kicker())
    c1 = pb.card(1)
    check(c1 and c1["acts"] and pb.tabs()[0] == "1", "palifico: the opening bid may be on ones, they're not wild", (c1, pb.tabs()))
    tvshot("09-palifico")
    set_dice({b: [2], a: [2, 2, 5], c: [1, 3, 6]})
    pb.tap_face(2, T("Ставлю", "Bid"))
    check(wait(lambda: E()["bid"] and E()["bid"]["f"] == 2), "1 two")
    nx = E()["turn"]
    pn = phone_of(nx)
    check(pn.wait_kind("hand"), "the next player's builder")
    allowed = [f for f in range(1, 7) if pn.card(f) and pn.card(f)["acts"]]
    check(allowed == [2], "palifico: only the opening face may be raised", allowed)
    pn.page.screenshot(path=os.path.join(SHOTS, "p05-palifico.png"))
    # a spectator reaction floats on the TV
    spect.tap(T("Блеф", "Bluff"))
    check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.pr-react').length") >= 1, 4), "a spectator's reaction floats on the TV")
    check(NAMES[3] in tv.evaluate("() => (document.querySelector('.pr-react') || {}).textContent || ''"), "... with the spectator's name")
    pn.tap(T("Не верю", "I doubt it"))                            # twos, no jokers: 2 2 2 = 3 >= 1 -> the caller loses
    check(wait_step("reveal", 5) and skip_reveal(), "a reveal in palifico")
    check(E()["last"]["wild"] is False and E()["last"]["count"] == 3, "palifico: ones did not count (c's 1 is not a two)", E()["last"])

    # ------------------------------------------------------------------ to the winner
    for _ in range(12):
        if G()["phase"] == "end":
            break
        if step() == "reveal":
            skip_reveal()
            host.tap(T("Следующий раунд|Итоги", "Next round|Results"), 5)
            wait(lambda: step() != "reveal" or G()["phase"] == "end", 5)
            continue
        if step() == "roll":
            wait_step("turn", 6)
        if step() != "turn":
            tv.wait_for_timeout(300)
            continue
        alive = [p for p in E()["seats"] if E()["count"][p] > 0]
        set_dice({p: [3] for p in alive})
        who = E()["turn"]
        ph = phone_of(who)
        if not E()["bid"]:
            ph.tap_face(5, T("Ставлю", "Bid"))                    # 1 five: there are none
            wait(lambda: E()["bid"] is not None, 5)
        else:
            ph.tap(T("Не верю", "I doubt it"))
            wait_step("reveal", 5)
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 10), "the last player with dice wins -> the final screen", (G()["phase"], screen(tv)))
    w = E()["winner"]
    check(w and G()["wins"].get(w) == 1, "the winner gets a win in the evening's score", G()["wins"])
    check(name_of(w) in tv.evaluate("() => TV.current().root.querySelector('.pr-winner-name').textContent"), "the final screen names the winner")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.pr-frow:not(.pr-frow--head)').length") == 3, "the score table lists the 3 players")
    tvshot("10-final")
    explore(tv, "final")
    check(wait(lambda: phone_of(w).kind() == "msg" and re.search(T("Победа", "You won"), phone_of(w).kicker())), "the winner's phone: victory")
    phone_of(w).page.screenshot(path=os.path.join(SHOTS, "p06-final.png"))
    voters = [phones[n] for n in NAMES[:2]]
    for ph in voters:
        ph.tap(T("Ещё партия", "Play again"))
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby"), "«Play again» by the phones' majority -> the lobby")
    check(G()["games"] == 1 and G()["wins"].get(w) == 1, "the evening's score stays in the room")

    # ------------------------------------------------------------------ game 2: 2 players, settings from the remote
    tv.wait_for_timeout(300)
    tv_press_id("host")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "the host dialog")
    none_btn = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    idx = [i for i, t in enumerate(none_btn) if re.search(T("Без ведущего", "No host"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", idx[0] if idx else 0)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => Pr.party.role().id()") is None), "no host now (the TV's host dialog)")
    for n in (NAMES[0], NAMES[2]):                       # Anna and Cara watch, Ben and Dan play
        tv_press_id("p-" + pid(n))
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(300)
    spect.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: sorted(p["name"] for p in G()["players"].values() if not p.get("watch")) == sorted([NAMES[1], NAMES[3]])), "two players, two spectators (the TV's player dialog)",
          [(p["name"], p.get("watch")) for p in G()["players"].values()])
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "the game rules from the lobby")
    for row, presses in (("wild", 1), ("calza", 1), ("timer", 1), ("dice", 2)):
        for _ in range(presses):
            tv_press_id(row)
    cfg = tv.evaluate("() => Pr.cfg")
    check(cfg["wild"] is False and cfg["calza"] is False and cfg["timer"] == 30 and cfg["dice"] == 5, "ones not wild, no «Spot on!», 30 s, 5 dice — set with the remote", cfg)
    tvshot("11-options")
    tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    tv.wait_for_timeout(300)
    check(fid(tv) == "start" or goto_id(tv, "start"), "«Start» can be reached")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "game" and step() == "roll"), "OK on Start -> the game")
    check(len(E()["seats"]) == 2 and all(E()["count"][p] == 5 for p in E()["seats"]), "2 players with 5 dice")
    check(wait_step("turn", 6), "the first turn")
    a = E()["turn"]
    pa = phone_of(a)
    check(pa.wait_kind("hand"), "the bid builder")
    check(pa.card(1)["acts"] and pa.tabs()[0] == "1", "ones not wild: the opening bid may be on ones", pa.tabs())
    check(not any(re.search(T("Точно", "Spot on"), x) for x in pa.buttons()), "no «Spot on!»")
    check(tv.evaluate("() => !!TV.current().root.querySelector('.pr-timer')"), "the TV shows the turn timer")
    view = json.loads(tv.evaluate("(p) => Pr.party.cur()[p].key", a))
    check(view.get("timer", {}).get("seconds") == 30, "the phone's view has the 30 s timer", view.get("timer"))
    tvshot("12-timer")
    tv.evaluate("() => { const g = Pr.party.state(); g.endsAt = Date.now() - 1; Pr.party.tick(); }")
    check(wait(lambda: E()["bid"] is not None and E()["hist"][-1]["by"] == a), "time ran out -> a bid is made for the player", E()["bid"])
    check(wait(lambda: re.search(T("Время вышло", "Time's up"), tv.evaluate("() => document.querySelector('.pr-ann').textContent"))), "the TV says the time ran out")
    bb = E()["turn"]
    phone_of(bb).tap(T("Не верю", "I doubt it"))
    check(wait_step("reveal", 5) and skip_reveal(), "a reveal")
    check(wait(lambda: tv.evaluate("() => Pr.party.room().vote() && Pr.party.room().vote().state().need") == 1), "no host: «Next» from the phones, 1 of 2 needed")
    phone_of(bb).tap(T("Дальше|Next", "Next"))
    check(wait(lambda: step() == "roll" and E()["round"] == 2), "one phone's «Next» -> round 2")
    wait_step("turn", 6)
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back on the table: the pause menu")
    check(G()["paused"], "the menu pauses the turn timer")
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i = [k for k, t in enumerate(labels) if re.search(T("Исключить", "Remove"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i[0])
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "kick"), "Remove a player")
    tvshot("13-kick")
    kicked = E()["seats"][0]
    tv_press_id("k-0")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
    tv.keyboard.press("Enter")
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "a player removed -> the other one wins", (G()["phase"], screen(tv)))
    check(E()["winner"] == E()["seats"][1] and E()["count"][kicked] == 0, "the remaining player is the winner")
    check(wait(lambda: phones[name_of(kicked)].ev("() => !document.querySelector('#join').hidden")), "the removed phone is back at the join screen")
    tv_press_id("menu")
    check(wait(lambda: screen(tv) == "home"), "Menu on the final screen -> home")
    st = tv.evaluate("() => TV.store.get('stats', {})")
    check(st.get("games") == 2 and st.get("rounds", 0) >= 6, "the home statistics count games and rounds", st)
    browser.close()


if __name__ == "__main__":
    main()
