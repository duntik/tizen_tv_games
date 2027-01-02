#!/usr/bin/env python3
"""«Насколько ты меня знаешь» / How Well Do You Know Me end to end: a real hub on 127.0.0.1:8936 (en) / 8937 (ru) with a
temporary state (KNOWME_HUB=cs runs the C# hub of the .tpk shell instead, KNOWME_HUB=lg the LG service hub), the TV
page over HTTP as in the shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch) that type and tap.

  Game 1 · «Компания» (Party), 4 players + a spectator, a host on a phone, one lap (4 questions)
    lobby: QR, a phone switches itself to spectator, a phone becomes the host, changes the rules and starts ·
    the intro: the hero's phone «You're the hero», the others «Guess what … will answer» · the hero answers, the others
    guess (free text: endings, a near answer, a different one; «Change my answer») · the TV shows ✓ without the words,
    its screen does not depend on the answers, no answer ever reaches localStorage · the reveal: the hero's card, then
    the guesses flip, a match glows, a near one is marked ≈ · the hero accepts the near one on the phone: +2 ·
    «Next» from the host · options on the phone («✎ My own answer» too), «Reveal now» from the remote, no guess ·
    reactions from the spectator · a TV restart mid-question asks it again · the final screen with awards, the phones'
    results, «Play again» by the phones' majority
  Game 2 · «Пара» (Couple), 2 players, no host: both answer about themselves and guess the other · «Next» by the
    majority · the other accepts a near guess · the same taste ♥ · compatibility % · ended from the pause menu: the
    verdict on the TV and the phones
  Game 3 · «Кто это сказал?» (Who said it?), 3 phones + a player on the remote (letters hidden on the TV keyboard):
    anonymous answers, the postcards, picking the authors on the phones and the remote, the authors revealed, points
  Game 4 · «Шкала» (Scale), 2 phones: the 1–10 slider on the phone (tap a value, drag), the ruler with the pins, 3/2/1
    points · «To the menu» closes the room: the evening is forgotten on the TV

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="knowme-hub-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша", "Ева"], ["Anna", "Ben", "Cara", "Dan", "Eve"])
CFG = {"mode": "crowd", "laps": 1, "rounds": 5, "wrounds": 3, "timer": 45, "depth": 0, "adult": False, "typos": True, "remote": False, "cats": None}
W = {
    "hero1": T("Пицца с ананасами", "Pineapple pizza"), "same1": T("пиццу с ананасами", "pineapple pizzas"), "near1": T("пицца", "pizza"),
    "other1": T("суши", "sushi"), "other1b": T("Борщ", "Curry"),
    "own": T("Мой вариант", "My own one"),
    "a_me": T("Море", "The seaside"), "a_guess": T("горы", "mountains"), "b_me": T("Горы и лес", "mountains and woods"), "b_guess": T("море", "seaside"),
    "cats": T("Кошки", "Cats"), "dogs": T("Собаки", "Dogs"),
    "w1": T("Гитара", "Guitar"), "w2": T("Скрипка", "Violin"), "w3": T("Барабаны", "Drums"), "wr": T("пианино", "piano"),
}
SECRET = [W["hero1"], W["same1"], W["other1"], W["other1b"]]


def main():
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
    except Exception:
        for name, text in errors:
            print("  console error [%s]: %s" % (name, text))
        raise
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


BTN = "#view .opts .btn, #view .nextbox .btn, #view .hostbox .btn"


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
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('input.input')) return 'text'; if (v.querySelector('.scale')) return 'scale'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => (document.querySelector('#view') || {}).textContent || ''")

    def buttons(self):
        return self.ev("() => Array.from(document.querySelectorAll('%s')).filter(b => !b.disabled).map(b => b.firstChild ? b.firstChild.textContent : b.textContent)" % BTN)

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

    def say(self, word, timeout=8):
        if not self.wait_kind("text", timeout):
            check(False, "phone %s: the text field is there" % self.name, (self.kind(), self.body()[:160]))
            return False
        for attempt in range(4):
            try:
                self.page.fill("#view input.input", word, timeout=2000)
                self.page.locator("#view form .btn.primary").tap(timeout=2000)
                self.page.wait_for_timeout(150)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: typing %s" % (self.name, word))
        return False

    def scale(self, n, drag=False):
        if not self.wait_kind("scale"):
            check(False, "phone %s: the scale is there" % self.name, (self.kind(), self.body()[:160]))
            return False
        if drag:
            r = self.ev("() => { const t = document.querySelector('#view .strack').getBoundingClientRect(); return [t.left, t.top, t.width, t.height]; }")
            x0, y = r[0] + r[2] * 0.02, r[1] + r[3] / 2
            x1 = r[0] + r[2] * (n - 1) / 9.0
            self.page.mouse.move(x0, y); self.page.mouse.down()
            for k in range(1, 9):
                self.page.mouse.move(x0 + (x1 - x0) * k / 8.0, y); self.page.wait_for_timeout(30)
            self.page.mouse.up()
        else:
            self.page.locator("#view .sticks button").nth(n - 1).tap()
        self.page.wait_for_timeout(120)
        shown = self.ev("() => document.querySelector('#view .sval').textContent")
        self.page.locator("#view > .btn.primary").tap()
        self.page.wait_for_timeout(150)
        return shown


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.knowme.cfg')) localStorage.setItem('tv.knowme.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Km.party.state()")

    def E():
        return TVp().evaluate("Km.party.state().E")

    def S():
        return TVp().evaluate("Km.party.state().step")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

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

    def phshot(ph, name):
        ph.page.screenshot(path=os.path.join(SHOTS, name + ".png"))

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def kb_type(word):
        for ch in word.lower():
            ok = goto_id(TVp(), "kb-sp" if ch == " " else "kb-" + ch)
            if not ok:
                check(False, "the remote keyboard has «%s»" % ch)
            TVp().keyboard.press("Enter")

    def reveal_done(timeout=25):
        return wait(lambda: TVp().evaluate("() => { const s = Km.party.state().step; return s && s.k === 'reveal' && (s.done || Date.now() - s.t0 >= s.doneAt); }"), timeout)

    def field():
        return TVp().evaluate("() => (TV.current().root.querySelector('.km-field') || {}).textContent || ''")

    def banner():
        return TVp().evaluate("() => (TV.current().root.querySelector('.km-banner') || {}).textContent || ''")

    def force(cat, with_opts, scale=False):
        """during the intro: make the round's question a known one (with or without options)"""
        qid = TVp().evaluate("""(a) => { const L = Knowme.BANK[LANG][a.cat].list.filter(q => !q.adult && !!q.scale === a.scale && (a.scale || !!q.opts === a.opts));
          const E = Km.party.state().E, q = L[0]; E.q = q.id; Km.party.changed(); return q.id; }""", {"cat": cat, "opts": with_opts, "scale": scale})
        return TVp().evaluate("(id) => Knowme.get(LANG, id)", qid)

    def mem():
        return TVp().evaluate("() => Km.party.mem()")

    def no_secrets(label, words):
        raw = TVp().evaluate("() => Object.keys(localStorage).map(k => k + '=' + localStorage.getItem(k)).join('\\n')")
        leaked = [w for w in words if w and w.lower() in raw.lower()]
        check(not leaked, "privacy %s: no answer in the TV's localStorage" % label, leaked)

    def secret_ok(label):
        """the TV DOM must not depend on the answers before the reveal: change every answer, repaint, compare"""
        same = TVp().evaluate("""() => {
          const M = Km.party.mem(), root = TV.current().root;
          const clean = h => h.replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '').replace(/ ?is-in/g, '');
          Km.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify([M.me, M.guess]);
          Object.keys(M.me).forEach(p => { M.me[p] = M.me[p] + 'xyz'; }); Object.keys(M.guess).forEach(p => { M.guess[p] = M.guess[p] + 'xyz'; });
          Km.party.repaint(); const b = clean(root.innerHTML);
          const s = JSON.parse(saved); M.me = s[0]; M.guess = s[1]; Object.assign(Km.party.mem(), { me: s[0], guess: s[1] }); Km.party.repaint();
          return a === b && a.indexOf('xyz') < 0;
        }""")
        check(same, "secrecy %s: the TV screen is the same whatever the answers are" % label)

    # ================================================================== game 1: «Компания»
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    tvshot("01-home")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Play opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.km-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 5), "5 phones joined", len(G()["players"]))
    A, B, C, D, Ev = [phones[n] for n in NAMES]
    Ev.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[4])].get("watch")), "a phone switches itself to spectator")
    A.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Km.party.role().id()") == pid(NAMES[0])), "a phone becomes the host")
    check(wait(lambda: A.kind() == "choice" and re.search(T("ведущий", "host"), A.kicker(), re.I)), "the host's phone: the rules and «Start»", A.kicker())
    phshot(A, "p01-host-lobby")
    A.tap(T("Время: 45", "Time: 45"))
    check(wait(lambda: tv.evaluate("() => Km.cfg.timer") == 60), "the host changes the time from the phone (45 -> 60 s)")
    tv.wait_for_timeout(300)
    check(re.search(T("60 с на ответ", "60 s to answer"), tv.evaluate("() => TV.current().root.textContent")), "the TV lobby shows the new rules")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-pchip.is-watch').length") == 1 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.km-pchip.is-host').length") == 1, "the lobby marks the spectator and the host")
    tvshot("02-lobby")
    explore(tv, "lobby")
    A.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "intro"), "the host starts the game from the phone -> the intro")
    e = E()
    check(len(e["seats"]) == 4 and pid(NAMES[4]) not in e["seats"] and e["total"] == 4 and G()["opts"]["timer"] == 60, "4 players, one lap = 4 questions, 60 s, the spectator has no seat", (e["seats"], e["total"]))
    check(e["hero"] == pid(NAMES[0]), "the first hero is the first player")
    q1 = force("friends", False)
    tv.wait_for_timeout(300)
    qtext = tv.evaluate("() => TV.current().root.querySelector('.km-qtext').textContent")
    check(NAMES[0] in qtext and q1["t"][1:] in qtext, "the TV's postcard: the hero's name and the question", qtext)
    check(wait(lambda: A.kind() == "msg" and re.search(T("герой", "hero"), A.kicker(), re.I)), "the hero's phone: «You're the hero of the round»", A.kicker())
    check(wait(lambda: B.kind() == "msg" and NAMES[0] in B.kicker()), "the others: the hero's name", B.kicker())
    tvshot("03-intro")

    # ------------------------------------------------------------------ round 1: answers, near match, accept
    check(wait_step("input", 6), "after the intro: input")
    check(A.wait_kind("text") and B.wait_kind("text"), "a question without options: the text field on every phone")
    check(re.search(T("о себе", "about yourself"), A.kicker()) and re.search(T("Что ответит", "What will"), B.kicker()) and NAMES[0] in B.kicker(), "the hero answers about themselves, the others guess", (A.kicker(), B.kicker()))
    check(q1["t"] in A.text(), "the field comes with the question", A.text())
    phshot(A, "p02-hero-input")
    phshot(B, "p03-guess-input")
    check(Ev.wait_kind("choice") and re.search(T("зритель", "spectator"), Ev.kicker(), re.I), "the spectator's phone: reactions", Ev.kicker())
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-pola--hero').length") == 1 and tv.evaluate("() => TV.current().root.querySelectorAll('.km-tok').length") == 3 and
          tv.evaluate("() => !!TV.current().root.querySelector('.km-timer-num')"), "the TV: the hero's polaroid, 3 guessers and the timer")
    A.say(W["hero1"])
    check(wait(lambda: mem()["me"].get(pid(NAMES[0])) == W["hero1"]), "the TV gets the hero's answer (in memory)")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.km-pola.is-done').length") == 1), "the TV marks the hero ✓ — without the words")
    check(W["hero1"].lower() not in tv.evaluate("() => TV.current().root.textContent").lower(), "the answer is not on the TV")
    check(wait(lambda: A.kind() == "choice" and W["hero1"] in A.body()), "the phone shows its own answer", A.body())
    phshot(A, "p04-answered")
    D.say(W["other1"])
    check(wait(lambda: D.kind() == "choice"), "Dan answered")
    D.tap(T("Изменить", "Change my answer"))
    check(D.wait_kind("text"), "«Change my answer» brings the field back")
    C.reopen(code)
    check(C.wait_kind("text", 10), "a reloaded phone gets its field back")
    secret_ok("input")
    no_secrets("input", [W["hero1"], W["other1"]])
    tvshot("04-input")
    B.say(W["same1"])
    C.say(W["near1"])
    D.say(W["other1b"])
    check(wait_step("reveal", 6), "everyone answered -> the reveal at once")
    no_secrets("reveal", SECRET)
    tv.wait_for_timeout(1300)
    flipped = tv.evaluate("() => TV.current().root.querySelectorAll('.km-card.is-flip').length")
    check(0 < flipped < 4, "the cards flip one by one (the hero's first)", flipped)
    check(tv.evaluate("() => TV.current().root.querySelector('.km-card.is-hero').classList.contains('is-flip')"), "the hero's card is the first")
    tvshot("05-flip", layout=False, pause=0)
    check(reveal_done(), "the reveal plays out")
    tv.wait_for_timeout(400)
    r = S()["r"]
    check(r["res"][pid(NAMES[1])] == "exact" and r["res"][pid(NAMES[2])] == "near" and r["res"][pid(NAMES[3])] == "none", "«%s» = «%s» exactly, «%s» is near, «%s» is not" % (W["same1"], W["hero1"], W["near1"], W["other1b"]), r["res"])
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-card.is-match').length") == 2 and tv.evaluate("() => TV.current().root.querySelectorAll('.km-card.is-near').length") == 1,
          "the match glows (and the hero's card), the near one is marked ≈")
    pops = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.km-card.has-pop .km-pop')).map(p => p.textContent)")
    check(pops == ["+2"], "+2 over the right guess", pops)
    check(re.search(T("Угадали: 1 из 3", "Guessed: 1 of 3"), banner()) and re.search("≈", banner()), "the banner: guessed 1 of 3, close answers up to the hero", banner())
    tvshot("06-reveal")
    check(wait(lambda: A.kind() == "choice" and any(re.search(T("≈ Засчитать", "≈ Accept"), b) and W["near1"].lower() in b.lower() for b in A.buttons())), "the hero's phone: «≈ Accept: %s»" % W["near1"], A.buttons())
    check(any(re.search(T("Засчитать", "Accept"), b) and W["other1b"].lower() in b.lower() for b in A.buttons()), "... and any other guess can be accepted too", A.buttons())
    check(not any(re.search(T("Засчитать", "Accept"), b) for b in B.buttons()), "only the hero accepts", B.buttons())
    check(wait(lambda: re.search(T("Почти", "Close"), C.kicker())), "the near guesser: «Close! Up to …»", C.kicker())
    phshot(A, "p05-accept")
    phshot(C, "p06-close")
    A.tap(T("≈ Засчитать", "≈ Accept"))
    check(wait(lambda: S()["r"]["ok"][pid(NAMES[2])] and S()["r"]["pts"][pid(NAMES[2])] == 2), "the hero accepts: the near guess counts, +2")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.km-card.is-acc').length") == 1, 4), "the accepted card glows on the TV")
    check(wait(lambda: re.search(T("Угадал", "You got it"), C.kicker())), "the guesser's phone says so", C.kicker())
    check(re.search(T("Засчитано", "Accepted"), tv.evaluate("() => TV.current().root.querySelector('.km-ann').textContent")), "the TV announces it")
    no_secrets("accept", SECRET)
    tvshot("07-accepted")
    check(wait(lambda: any(re.search(T("^Дальше", "^Next"), b) for b in A.buttons())) and not any(re.search(T("^Дальше", "^Next"), b) for b in B.buttons()), "with a host online only the host has «Next»", (A.buttons(), B.buttons()))
    check(fid(tv) == "next", "the TV focuses «Next» for the remote", fid(tv))
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 2), "the host's «Next» -> question 2")
    e = E()
    check(e["scores"][pid(NAMES[1])] == 2 and e["scores"][pid(NAMES[2])] == 2 and e["scores"][pid(NAMES[3])] == 0 and e["hero"] == pid(NAMES[1]), "scores applied; the hero rotates", (e["scores"], e["hero"]))
    check(not mem()["me"] and not mem()["guess"], "the round's answers are gone from memory")

    # ------------------------------------------------------------------ round 2: options, own answer, reveal now, no guess, reactions
    q2 = force("friends", True)
    check(wait_step("input", 6), "question 2: input")
    check(B.wait_kind("choice") and C.wait_kind("choice"), "a question with options: buttons on the phones")
    opts = B.buttons()
    check(q2["opts"][0] in opts[0] and re.search(T("Свой ответ", "own answer"), opts[-1]), "the options and «✎ My own answer»", opts)
    phshot(C, "p07-options")
    B.tap("^" + re.escape(q2["opts"][1]) + "$")
    C.tap("^" + re.escape(q2["opts"][1]) + "$")
    D.tap(T("Свой ответ", "own answer"))
    check(D.wait_kind("text"), "«✎ My own answer» opens the text field")
    D.say(q2["opts"][1].upper() + "!")
    Ev.tap(T("Ми-ми-ми", "Aww"))
    check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.km-react').length") >= 1, 4), "a spectator's reaction floats on the TV")
    check(NAMES[4] in tv.evaluate("() => (document.querySelector('.km-react') || {}).textContent || ''"), "... with the spectator's name")
    wait(lambda: len(mem()["guess"]) == 2, 4)
    tv.wait_for_timeout(300)
    tv_press_id("reveal")
    check(wait_step("reveal", 4), "«Reveal now» from the remote: without Anna's guess")
    check(reveal_done(), "question 2 revealed")
    r = S()["r"]
    check(r["res"][pid(NAMES[2])] == "exact" and r["res"][pid(NAMES[3])] == "exact" and r["res"][pid(NAMES[0])] == "skip", "a picked option and the same typed in capitals are exact; no guess", r["res"])
    check(tv.evaluate("() => !!TV.current().root.querySelector('.km-card.is-none')"), "the TV shows «—» for no guess")
    check(wait(lambda: re.search(T("Нет догадки", "No guess"), A.kicker())), "the host without a guess: «No guess»", A.kicker())
    tvshot("08-options-reveal")
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 3), "question 3")

    # ------------------------------------------------------------------ round 3: a TV restart mid-question asks it again
    check(wait_step("input", 6), "question 3: input")
    def answer_one(ph, word):
        """answer whatever the phone shows: the text field, or the first option"""
        if not wait(lambda: ph.kind() in ("text", "choice"), 6):
            return False
        if ph.kind() == "text":
            return ph.say(word)
        ph.page.locator("#view .opts .btn").first.tap()
        ph.page.wait_for_timeout(200)
        return True
    qid3 = E()["q"]
    answer_one(A, W["w1"]); answer_one(B, W["w2"])
    wait(lambda: len(mem()["me"]) + len(mem()["guess"]) >= 2, 4)
    no_secrets("before restart", [W["w1"], W["w2"]])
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
    check(wait(lambda: screen(tv) == "game", 10), "the game resumes")
    check(wait(lambda: step() in ("intro", "input") and E()["q"] == qid3 and E()["round"] == 3, 6), "the same question is asked again (the answers were only in memory)", (step(), E()["round"]))
    check(not mem()["me"] and not mem()["guess"], "no answers survived the restart")
    check(re.search(T("Вопрос заново", "The question again"), tv.evaluate("() => TV.current().root.querySelector('.km-ann').textContent")), "the TV says why")
    check(E()["scores"][pid(NAMES[1])] == 2, "the scores survived the restart", E()["scores"])
    check(wait_step("input", 6), "question 3 again: input")
    hero = E()["hero"]

    def play_round(answers):
        """everyone answers: the hero with `answers[0]`, the guessers with the others (options: the first one)"""
        qq = TVp().evaluate("(id) => Knowme.get(LANG, id)", E()["q"])
        seats = E()["seats"]
        for i, p in enumerate(seats):
            ph = [x for x in phones.values() if pid(x.name) == p][0]
            if not wait(lambda: ph.kind() in ("text", "choice"), 6):
                continue
            if ph.kind() == "choice" and qq.get("opts"):
                ph.tap("^" + re.escape(qq["opts"][0 if (p == E()["hero"] or i % 2) else 1]) + "$")
            else:
                ph.say(answers[i % len(answers)])
    play_round([W["w1"], W["w1"], W["w3"], W["w2"]])
    check(wait_step("reveal", 8) and reveal_done(), "question 3 revealed")
    tv.wait_for_timeout(300)
    tv.keyboard.press("Enter")
    check(wait(lambda: step() == "intro" and E()["round"] == 4), "OK on the remote («Next» has the focus) -> question 4")
    check(wait_step("input", 6), "question 4: input")
    play_round([W["w2"], W["w2"], W["w2"], W["w1"]])
    check(wait_step("reveal", 8) and reveal_done(), "question 4 revealed")
    check(wait(lambda: re.search(T("Итоги", "Results"), " ".join(A.buttons()))), "the last question: «Results»", A.buttons())
    A.tap(T("Итоги", "Results"))
    check(wait(lambda: screen(tv) == "final" and G()["phase"] == "end", 6), "the final screen")
    tv.wait_for_timeout(600)
    aw = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.km-award-title')).map(e => e.textContent)")
    check(any(re.search(T("Лучше всех знает", "Knows"), a) for a in aw) and any(re.search(T("Загадка вечера", "Mystery of the evening"), a) for a in aw), "awards: who knows whom best, the mystery of the evening", aw)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-frow:not(.km-frow--head)').length") == 4, "the table: 4 players")
    no_secrets("final", SECRET + [W["w1"], W["w2"], W["w3"]])
    check(not mem()["me"] and not mem()["guess"], "the final: no answers in memory")
    tvshot("09-final")
    check(wait(lambda: A.kind() == "msg" and re.search(T("Место", "Place"), A.body())), "the phones' results: place and points", A.body())
    check(wait(lambda: Ev.kind() == "msg" and re.search(T("окончена", "over"), Ev.kicker())), "the spectator sees the game is over")
    phshot(B, "p08-final")
    for ph in (A, B, C):
        ph.tap(T("Ещё партия", "Play again"))
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby", 8), "«Play again» by the phones' majority -> the lobby")

    # ================================================================== game 2: «Пара»
    C.tap(T("смотреть", "only want to watch")); D.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[2])].get("watch") and G()["players"][pid(NAMES[3])].get("watch")), "two more spectators: two players left")
    A.tap(T("Режим", "Mode"))
    check(wait(lambda: tv.evaluate("() => Km.cfg.mode") == "pair"), "the host switches the mode to «Couple»")
    tv.evaluate("() => { Km.party.role().set(null); }")
    check(wait(lambda: tv.evaluate("() => Km.party.role().id()") is None), "no host this time")
    tv.wait_for_timeout(300)
    tvshot("10-lobby-pair")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and step() == "intro" and E()["opts"]["mode"] == "pair"), "a couple game from the remote")
    force("food", False)
    check(wait_step("input", 6), "pair: input")
    check(A.wait_kind("text") and re.search(T("Шаг 1 из 2", "Step 1 of 2"), A.kicker()), "step 1: about yourself", A.kicker())
    tvshot("11-pair-input")
    A.say(W["a_me"])
    check(wait(lambda: A.kind() == "text" and re.search(T("Шаг 2 из 2", "Step 2 of 2"), A.kicker()) and NAMES[1] in A.kicker()), "step 2: what will the partner answer", A.kicker())
    phshot(A, "p09-pair-step2")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.km-tick.is-on').length") == 1), "the TV ticks «about me» for Anna")
    A.say(W["a_guess"])
    B.say(W["b_me"]); B.say(W["b_guess"])
    check(wait_step("reveal", 6) and reveal_done(), "both answered twice -> the reveal")
    r = S()["r"]
    check(r["res"][pid(NAMES[1])] == "exact" and r["res"][pid(NAMES[0])] == "near", "Ben guessed Anna; Anna's guess is near", r["res"])
    check(wait(lambda: any(re.search(T("Засчитать", "Accept"), b) for b in B.buttons())) and not any(re.search(T("Засчитать", "Accept"), b) for b in A.buttons()), "the one it's about (Ben) may accept Anna's guess", (A.buttons(), B.buttons()))
    tvshot("12-pair-reveal")
    B.tap(T("Засчитать", "Accept"))
    check(wait(lambda: S()["r"]["ok"][pid(NAMES[0])]), "accepted: both guessed each other")
    check(wait(lambda: "100%" in tv.evaluate("() => TV.current().root.querySelector('.km-rv-pct').textContent")), "compatibility 100%")
    phshot(A, "p10-pair-result")
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 2), "«Next» by the majority (1 of 2)")
    force("friends", True)
    check(wait_step("input", 6), "pair question 2")
    qq = TVp().evaluate("(id) => Knowme.get(LANG, id)", E()["q"])
    A.tap("^" + re.escape(qq["opts"][0]) + "$"); A.tap("^" + re.escape(qq["opts"][1]) + "$")
    B.tap("^" + re.escape(qq["opts"][0]) + "$"); B.tap("^" + re.escape(qq["opts"][0]) + "$")
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    r = S()["r"]
    check(r["same"] and r["ok"][pid(NAMES[1])] and not r["ok"][pid(NAMES[0])], "the same answer about themselves: the same taste; Anna missed", r)
    check(re.search(T("Вкусы совпали", "Same taste"), banner()) and re.search(T("совместимость 75%", "compatibility 75%"), banner()), "the banner: same taste ♥, compatibility 75%", banner())
    # end the game from the pause menu
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and G()["paused"], "Back: the pause menu, paused")
    for _ in range(8):
        if re.search(T("Закончить", "End this game"), tv.evaluate("() => TV.focused() ? TV.focused().textContent : ''")):
            break
        tv.keyboard.press("ArrowDown"); tv.wait_for_timeout(60)
    tv.keyboard.press("Enter"); tv.wait_for_timeout(200)
    tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final", 6), "«End this game» -> the final screen")
    tv.wait_for_timeout(500)
    pct = tv.evaluate("() => (TV.current().root.querySelector('.km-final-pct') || {}).textContent")
    check(pct == "75%" and tv.evaluate("() => TV.current().root.querySelector('.km-winner-name').textContent") == tv.evaluate("() => Knowme.verdict(75, LANG).title"), "the couple's final: compatibility and a verdict", pct)
    check(wait(lambda: re.search("75%", A.kicker())), "the phones show the compatibility", A.kicker())
    phshot(A, "p11-pair-final")
    tvshot("13-pair-final")
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "«Play again» from the remote")

    # ================================================================== game 3: «Кто это сказал?» with a remote player
    C.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: not G()["players"][pid(NAMES[2])].get("watch")), "Cara plays again")
    tv.evaluate("() => { Km.cfg.mode = 'who'; Km.cfg.remote = true; Km.cfg.wrounds = 3; Km.saveCfg(); Km.party.repaint(); }")
    tv.wait_for_timeout(300)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-pchip.is-remote').length") == 1, "the lobby shows the remote player")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "who" and len(E()["seats"]) == 4), "«Who said it?»: 3 phones + the remote")
    force("dreams", False)
    check(wait_step("input", 6), "who: input")
    check(A.wait_kind("text") and re.search(T("никто не узнает", "nobody will know"), A.kicker()), "anonymous: «nobody will know it was you»", A.kicker())
    check(wait(lambda: tv.evaluate("() => !!document.querySelector('.km-pad [data-id=kb-ok]')"), 4), "the TV shows the remote player's keyboard")
    A.say(W["w1"]); B.say(W["w2"]); C.say(W["w3"])
    kb_type(W["wr"])
    field_dots = tv.evaluate("() => document.querySelector('.km-kb-field').textContent")
    check(set(field_dots.strip()) == {"•"} and len(field_dots.strip()) == len(W["wr"]), "the remote's letters are hidden as dots", field_dots)
    tvshot("14-remote-keyboard", layout=False)
    goto_id(tv, "kb-ok"); tv.keyboard.press("Enter")
    check(wait_step("guess", 6), "everyone answered -> the guessing")
    tv.wait_for_timeout(400)
    posts = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.km-post-word')).map(e => e.textContent)")
    check(sorted(p.lower() for p in posts) == sorted(w.lower() for w in (W["w1"], W["w2"], W["w3"], W["wr"])), "the TV shows the four answers on postcards, without names", posts)
    tvshot("15-who-cards")
    check(A.wait_kind("choice") and re.search(T("Кто это написал", "Who wrote this"), A.kicker()), "the phone asks who wrote each card", A.kicker())
    phshot(A, "p12-who-pick")
    cards = E()["cards"]
    who = {pid(NAMES[0]): NAMES[0], pid(NAMES[1]): NAMES[1], pid(NAMES[2]): NAMES[2], "tv": T("Пульт", "Remote")}
    # Anna guesses every author right; Ben guesses the first name offered; Cara too
    for _ in range(3):
        t = TVp().evaluate("() => Km.party.task(%s)" % json.dumps(pid(NAMES[0])))
        if t["kind"] != "pick":
            break
        A.tap("^" + re.escape(who[cards[t["card"]]]) + "$")
        wait(lambda: TVp().evaluate("() => Km.party.task(%s).card" % json.dumps(pid(NAMES[0]))) != t["card"], 3)
    for ph in (B, C):
        for _ in range(3):
            if not wait(lambda: ph.kind() == "choice" and re.search(T("Кто это", "Who wrote"), ph.kicker()), 3):
                break
            ph.page.locator("#view .opts .btn").first.tap(); ph.page.wait_for_timeout(250)
    check(wait(lambda: tv.evaluate("() => !!document.querySelector('.km-pad [data-id^=kb-p-]')"), 4), "the remote player picks authors by name")
    for _ in range(3):
        if not tv.evaluate("() => !!document.querySelector('.km-pad [data-id^=kb-p-]')"):
            break
        tv.evaluate("() => TV.focus(document.querySelector('.km-pad [data-id^=kb-p-]'), true)")
        tv.keyboard.press("Enter"); tv.wait_for_timeout(250)
    check(wait_step("reveal", 8) and reveal_done(), "everyone picked -> the authors are revealed")
    tv.wait_for_timeout(400)
    r = S()["r"]
    check(r["pts"][pid(NAMES[0])] == 6 and len(r["cards"]) == 4, "Anna named all three other authors: 6 points", r["pts"])
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-post.is-flip .km-post-author').length") == 4, "every postcard shows its author")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-post-guess .is-right').length") >= 3, "the right guessers are marked on the cards")
    tvshot("16-who-reveal")
    check(wait(lambda: re.search(T("Угадано авторов: 3 из 3", "Authors guessed: 3 of 3"), A.kicker())), "Anna's phone: 3 of 3", A.kicker())
    tv.evaluate("() => { Km.party.state().E.over = true; Km.party.finish(); }")
    check(wait(lambda: screen(tv) == "final"), "the who game's final")
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")

    # ================================================================== game 4: «Шкала»
    C.tap(T("смотреть", "only want to watch"))
    tv.evaluate("() => { Km.cfg.mode = 'scale'; Km.cfg.remote = false; Km.cfg.laps = 1; Km.saveCfg(); Km.party.repaint(); }")
    check(wait(lambda: len([p for p in G()["players"].values() if not p.get("watch") and not p.get("gone")]) == 2), "two players for the scale")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "scale"), "«Scale»")
    qs = TVp().evaluate("(id) => Knowme.get(LANG, id)", E()["q"])
    check(qs and qs.get("scale"), "a 1–10 question", qs)
    check(wait_step("input", 6), "scale: input")
    check(A.wait_kind("scale") and B.wait_kind("scale"), "the slider on both phones")
    ends = A.ev("() => document.querySelector('#view .sends').textContent")
    check(qs["scale"]["lo"] in ends and qs["scale"]["hi"] in ends, "the phone labels the two ends", ends)
    phshot(A, "p13-scale")
    check(A.scale(7) == "7", "the hero taps 7 on the phone")
    got = B.scale(6, drag=True)
    check(got == "6", "the guesser drags the slider to 6", got)
    check(wait_step("reveal", 6) and reveal_done(), "the ruler")
    tv.wait_for_timeout(400)
    r = S()["r"]
    check(r["scale"]["hero"] == 7 and r["pts"][pid(NAMES[1])] == 2, "one off: 2 points", r)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.km-pin.is-flip').length") == 2, "the hero's heart and the guesser's pin on the ruler")
    tvshot("17-scale")
    check(wait(lambda: re.search(T(r"Близко! \+2", r"Close! \+2"), B.kicker())), "the phone: close, +2", B.kicker())
    phshot(B, "p14-scale-result")
    tv.evaluate("() => { Km.party.state().E.over = true; Km.party.finish(); }")
    check(wait(lambda: screen(tv) == "final"), "the scale game's final")
    tv_press_id("menu")
    check(wait(lambda: screen(tv) == "home"), "«Menu» closes the room")
    check(tv.evaluate("() => localStorage.getItem('tv.knowme.party')") is None, "the evening is forgotten on the TV (no saved room)")
    st = json.loads(tv.evaluate("() => localStorage.getItem('tv.knowme.stats')") or "{}")
    check(st.get("games", 0) >= 4 and st.get("pairBest") == 75, "anonymous statistics only: games, the best compatibility", st)
    seen = json.loads(tv.evaluate("() => localStorage.getItem('tv.knowme.seen')") or "{}").get(LANG) or []
    check(len(seen) >= 8 and all(re.match(r"^[a-z]+-[0-9a-z]+$", s) for s in seen), "the asked questions are remembered by id", seen[:5])
    check(wait(lambda: re.search(T("завершена", "over"), A.ev("() => document.body.innerText"), re.I) or A.ev("() => !document.querySelector('#game') || document.querySelector('#game').hidden"), 6), "the phones leave the game", A.body()[:100])
    browser.close()


if __name__ == "__main__":
    main()
