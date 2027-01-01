#!/usr/bin/env python3
"""«Ассоциации-синхрон» / Think Alike end to end: a real hub on 127.0.0.1:8996 (en) / 8997 (ru) with a temporary state
(SYNC_HUB=cs runs the C# hub of the .tpk shell instead, SYNC_HUB=lg the LG service hub), the TV page over HTTP as in
the shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch) that type their words.

  Game 1 · «In sync», 4 players + a spectator, a host on a phone, 5 rounds
    lobby: QR, a phone switches itself to spectator, a phone becomes the host and changes the rules and starts ·
    intro -> the text field on every phone with the timer · answers arrive as ✓ on the TV, the TV DOM does not depend
    on them · a phone reload keeps the field, «Change my answer» · the reveal: cards flip one by one, equal answers
    (case, endings, punctuation) group and glow, +3 pops, the banner · «Next» from the host's phone · a merge the host
    proposes (passes at once) · typos forgiven · the TV suggests look-alike words, the host says yes -> perfect sync ·
    a TV restart mid-reveal · time runs out -> «no answer» · spectator reactions · the final screen, the phones'
    results, «Play again» by the phones' majority
  Game 2 · «Pair», 2 players, no host, 3 matches in 6 rounds, the rules from the remote
    «Next» by the majority of the phones · a miss, compatibility % and the goal dots · a merge voted by the other
    player (yes) and one voted down (no) · won early
  Game 3 · «Chain» with a player on the remote (the TV keyboard, letters hidden) · the next prompt from the matched
    word · «Merge…» from the remote · the chain breaks · end the game from the pause menu
  Game 4 · «Meet in the middle», 2 players: a miss shows the closeness, try 2 asks for a word between the answers,
    a match on try 2 scores 3 · the menu from the final screen

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="sync-hub-")
NAMES = T(["Аня", "Борис", "Вика", "Гоша", "Ева"], ["Anna", "Ben", "Cara", "Dan", "Eve"])
CFG = {"mode": "sync", "rounds": 5, "goal": 0, "timer": 30, "level": 0, "typos": True, "synonyms": True, "remote": False, "cats": None}
W = {
    "apple": T("Яблоко", "Apple"), "apples": T("яблоки", "apples"), "APPLE": T("ЯБЛОКО!", "APPLE!"), "pear": T("Груша", "Pear"), "plum": T("слива", "plum"),
    "plane": T("самолёт", "plane"), "liner": T("лайнер", "airliner"), "train": T("поезд", "train"),
    "phone": T("телефон", "banana"), "phone2": T("Телифон", "Bananna"), "radio": T("радио", "radio"),
    "rain": T("дождь", "rain"), "rain2": T("дождик", "raindrop"),
    "snow": T("Снег", "Snow"), "winter": T("зима", "winter"), "fruit": T("фрукт", "fruit"), "fruits": T("Фрукты", "fruits"),
}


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

    def ev(self, js):
        return self.page.evaluate(js)

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('input.input')) return 'text'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }")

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

    def timer(self):
        return self.ev("() => !!document.querySelector('#view .timer, #timer, .tbar, .timerbar, [class*=timer]')")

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
        """type a word into the text field and send it"""
        if not self.wait_kind("text", timeout):
            check(False, "phone %s: the text field is there" % self.name, (self.kind(), self.body()[:120]))
            return False
        for attempt in range(4):
            try:
                self.page.fill("#view input.input", word, timeout=2000)
                self.page.locator("#view form .btn.primary").tap(timeout=2000)
                self.page.wait_for_timeout(120)
                return True
            except Exception:
                self.page.wait_for_timeout(300)
        check(False, "phone %s: typing %s" % (self.name, word))
        return False


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.sync.cfg')) localStorage.setItem('tv.sync.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Sy.party.state()")

    def E():
        return TVp().evaluate("Sy.party.state().E")

    def S():
        return TVp().evaluate("Sy.party.state().step")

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
            clip = t.evaluate("""() => { const root = TV.current().root, bad = [];
              const h = root.querySelector('.tv-hints'); if (!h) return bad; const limit = h.getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll'))) return;
                if (el.closest('.sy-card') || el.closest('.sy-labels')) return; const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def kb_type(word):
        for ch in word:
            ok = goto_id(TVp(), "kb-" + ch)
            if not ok:
                check(False, "the remote keyboard has «%s»" % ch)
            TVp().keyboard.press("Enter")

    def phshot(ph, name):
        ph.page.screenshot(path=os.path.join(SHOTS, name + ".png"))

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def reveal_done(timeout=25):
        return wait(lambda: TVp().evaluate("() => { const s = Sy.party.state().step; return s && s.k === 'reveal' && (s.done || Date.now() - s.t0 >= s.doneAt); }"), timeout)

    def field():
        return TVp().evaluate("() => (TV.current().root.querySelector('.sy-field') || {}).textContent || ''")

    def banner():
        return TVp().evaluate("() => (TV.current().root.querySelector('.sy-banner') || {}).textContent || ''")

    def groups():
        s = S()
        return [sorted(g["members"]) for g in s["r"]["groups"]] if s and s.get("r") else None

    def answer_all(words, skip=()):
        for n, w in words.items():
            if n in skip:
                continue
            phones[n].say(w)

    def secret_ok(label):
        """the TV DOM must not depend on the answers before the reveal: change every answer, repaint, compare"""
        same = TVp().evaluate("""() => {
          const g = Sy.party.state(), s = g.step, root = TV.current().root;
          const clean = h => h.replace(/style="[^"]*"/g, '').replace(/ ?tv-anim-[a-z]+/g, '').replace(/ ?is-bump/g, '');
          Sy.party.repaint(); const a = clean(root.innerHTML);
          const saved = JSON.stringify(s.ans);
          Object.keys(s.ans).forEach(p => { s.ans[p] = s.ans[p] + 'xyz'; });
          Sy.party.repaint(); const b = clean(root.innerHTML);
          s.ans = JSON.parse(saved); Sy.party.repaint();
          return a === b && a.indexOf('xyz') < 0;
        }""")
        check(same, "secrecy %s: the TV screen is the same whatever the answers are" % label)

    # ------------------------------------------------------------------ game 1: lobby
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    tvshot("01-home")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Play opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.sy-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 5), "5 phones joined", len(G()["players"]))
    A, B, C, D, Ev = [phones[n] for n in NAMES]
    Ev.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[4])].get("watch")), "a phone switches itself to spectator")
    A.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Sy.party.role().id()") == pid(NAMES[0])), "a phone becomes the host")
    check(wait(lambda: A.kind() == "choice" and re.search(T("ведущий", "host"), A.kicker(), re.I)), "the host's phone: the rules and «Start»", A.kicker())
    phshot(A, "p01-host-lobby")
    A.tap(T("Время: 30", "Time: 30"))
    check(wait(lambda: tv.evaluate("() => Sy.cfg.timer") == 45), "the host changes the time from the phone (30 -> 45 s)")
    A.tap(T("Время: 45", "Time: 45"))
    check(wait(lambda: tv.evaluate("() => Sy.cfg.timer") == 60), "... and again (45 -> 60 s)")
    tv.wait_for_timeout(300)
    check(re.search(T("60 с на ответ", "60 s to answer"), tv.evaluate("() => TV.current().root.textContent")), "the TV lobby shows the new rules")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.sy-pchip.is-watch').length") == 1 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.sy-pchip.is-host').length") == 1, "the lobby marks the spectator and the host")
    tvshot("02-lobby")
    explore(tv, "lobby")
    A.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "intro"), "the host starts the game from the phone -> the intro")
    e = E()
    check(len(e["seats"]) == 4 and pid(NAMES[4]) not in e["seats"] and e["total"] == 5 and G()["opts"]["timer"] == 60, "4 players, 5 rounds, 60 s, the spectator has no seat", (e["seats"], e["total"]))
    tv.wait_for_timeout(500)
    check(tv.evaluate("() => TV.current().root.querySelector('.sy-qtext').textContent") == e["prompt"]["t"], "the TV shows the prompt", e["prompt"])
    tvshot("03-intro")
    check(wait(lambda: A.kind() == "msg" and e["prompt"]["t"] in A.text()), "the phones show the prompt in the intro", A.text())

    # ------------------------------------------------------------------ round 1: answers and the reveal
    check(wait_step("input", 6), "after the intro: input")
    check(A.wait_kind("text") and B.wait_kind("text"), "every player gets the text field")
    check(E()["prompt"]["t"] in A.text(), "the field comes with the prompt", A.text())
    check(A.ev("() => !!document.querySelector('#view input.input[maxlength=\"40\"]')"), "an answer is at most 40 characters")
    phshot(B, "p02-input")
    check(Ev.wait_kind("choice") and re.search(T("зритель", "spectator"), Ev.kicker(), re.I), "the spectator's phone: reactions", Ev.kicker())
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.sy-token').length") == 4 and tv.evaluate("() => !!TV.current().root.querySelector('.sy-timer-num')"), "the TV: 4 player tokens and the timer")
    A.say(W["apple"])
    check(wait(lambda: (S()["ans"] or {}).get(pid(NAMES[0])) == W["apple"]), "the TV gets the first answer")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sy-token.is-done').length") == 1), "the TV marks that player ✓ — without the word")
    check(W["apple"].lower() not in tv.evaluate("() => TV.current().root.textContent").lower(), "the word is not on the TV")
    check(wait(lambda: A.kind() == "choice" and W["apple"] in A.body()), "the phone shows its own answer", A.body())
    phshot(A, "p03-answered")
    D.say(W["plum"])
    check(wait(lambda: D.kind() == "choice"), "Dan answered")
    D.tap(T("Изменить", "Change my answer"))
    check(D.wait_kind("text"), "«Change my answer» brings the field back")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sy-token.is-done').length") == 1), "while changing, the TV shows the player as writing")
    C.reopen(code)
    check(C.wait_kind("text", 10), "a reloaded phone gets its field back")
    secret_ok("input")
    tvshot("04-input")
    B.say(W["apples"])
    D.say(W["pear"])
    C.say(W["APPLE"])
    check(wait_step("reveal", 6), "everyone answered -> the reveal at once (no waiting for the timer)")
    check(S()["ans"][pid(NAMES[3])] == W["pear"], "the changed answer counts", S()["ans"])
    tv.wait_for_timeout(1500)
    flipped = tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-flip').length")
    check(0 < flipped < 4, "the cards flip one by one", flipped)
    tvshot("05-flip", layout=False, pause=0)
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-flip').length") == 4, 6), "all 4 cards flip")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelector('.sy-field').classList.contains('is-grouped')"), 5), "the cards fly into groups")
    g = groups()
    check(g and g[0] == sorted([pid(NAMES[0]), pid(NAMES[1]), pid(NAMES[2])]), "«Яблоко», «яблоки», «ЯБЛОКО!» are one answer", g)
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-match').length") == 3 and tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-top').length") == 3, "3 cards glow as the top group")
    check(reveal_done(), "the reveal plays out")
    tv.wait_for_timeout(400)
    pops = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.sy-card.has-pop .sy-pop')).map(p => p.textContent)")
    check(sorted(pops) == ["+3", "+3", "+3"], "+3 pops over each matching card", pops)
    check(re.search(T("Синхрон", "In sync"), banner()) and W["apple"] in banner(), "the banner: the top answer ×3", banner())
    tvshot("06-reveal")
    check(wait(lambda: A.kind() == "choice" and re.search(T(r"Совпало! \+3", r"A match! \+3"), A.kicker())), "the host's phone: a match +3 and «Next»", A.kicker())
    check(wait(lambda: re.search(T("Без совпадения", "No match"), D.kicker())), "the odd one out: no match", D.kicker())
    phshot(B, "p04-result")
    check(wait(lambda: any(re.search(T("^Дальше", "^Next"), b) for b in A.buttons()) and B.kind() == "choice") and not any(re.search(T("^Дальше", "^Next"), b) for b in B.buttons()), "with a host online only the host has «Next»", (A.buttons(), B.buttons()))
    check(fid(tv) == "next", "the TV focuses «Next» for the remote", fid(tv))
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 2), "the host's «Next» -> round 2")
    e = E()
    check(e["scores"][pid(NAMES[0])] == 3 and e["scores"][pid(NAMES[3])] == 0 and e["streak"][pid(NAMES[1])] == 1, "scores and streaks are applied", e["scores"])

    # ------------------------------------------------------------------ round 2: the host merges two answers
    check(wait_step("input", 6), "round 2: input")
    answer_all({NAMES[0]: W["plane"], NAMES[1]: W["liner"], NAMES[2]: W["liner"], NAMES[3]: W["train"]})
    check(wait_step("reveal", 6) and reveal_done(), "round 2 revealed")
    check(len(groups()) == 3, "plane / liner ×2 / train: 3 groups", groups())
    check(wait(lambda: any(re.search(T("то же, что", "means the same"), b) for b in A.buttons())), "a player can propose a merge", A.buttons())
    A.tap(T("то же, что", "means the same"))
    check(A.wait_kind("choice") and re.search(T("С каким", "Which word"), A.kicker()), "the phone lists the other answers", A.kicker())
    phshot(A, "p05-merge-pick")
    A.tap("^" + re.escape(W["liner"].capitalize()))
    check(wait(lambda: len(groups()) == 2), "the host's own merge passes at once: plane = liner", groups())
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-match').length") == 3, 4), "the merged cards fly together and glow")
    tv.wait_for_timeout(700)
    check(S()["r"]["pts"][pid(NAMES[0])] == 3, "the host's answer is in the top group now: +3", S()["r"]["pts"])
    check(re.search(T("Засчитано", "Counted as one"), tv.evaluate("() => TV.current().root.querySelector('.sy-ann').textContent")), "the TV announces the merge")
    tvshot("07-merged")
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 3), "round 3")

    # ------------------------------------------------------------------ round 3: typos + the TV's look-alike suggestion -> perfect sync
    check(wait_step("input", 6), "round 3: input")
    answer_all({NAMES[0]: W["rain"], NAMES[1]: W["rain2"], NAMES[2]: W["rain"], NAMES[3]: W["rain"]})
    check(wait_step("reveal", 6) and reveal_done(), "round 3 revealed")
    check(len(groups()) == 2, "«%s» and «%s» are not merged by themselves" % (W["rain"], W["rain2"]), groups())
    check(wait(lambda: S().get("prop") and S()["prop"]["by"] == "tv", 4), "the TV suggests the look-alike words", S().get("prop"))
    check(wait(lambda: A.kind() == "choice" and re.search(T("одинаковыми", "the same"), A.kicker())), "the host is asked «Count them as the same?»", A.kicker())
    check(not re.search(T("одинаковыми", "Count them"), B.kicker()), "with a host, only the host decides", B.kicker())
    check(re.search(T("Одно и то же", "The same"), banner()), "the TV shows the question", banner())
    check(tv.evaluate("() => !!TV.current().root.querySelector('[data-id=same]')") and tv.evaluate("() => !!TV.current().root.querySelector('[data-id=diff]')"), "the remote can decide too")
    phshot(A, "p06-vote")
    tvshot("08-suggest")
    A.tap(T("Да, одно", "Yes, the same"))
    check(wait(lambda: len(groups()) == 1 and S()["r"]["full"]), "yes -> one group of 4: perfect sync", groups())
    tv.wait_for_timeout(900)
    check(re.search(T("Полный синхрон", "Perfect sync"), banner()), "the banner: perfect sync", banner())
    check(S()["r"]["pts"][pid(NAMES[0])] == 5 + 1 and S()["r"]["pts"][pid(NAMES[3])] == 5, "perfect sync +2; a third scoring round in a row +1", S()["r"]["pts"])
    tvshot("09-perfect")
    # a TV restart mid-reveal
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
    check(wait(lambda: screen(tv) == "game" and step() == "reveal", 10), "the game resumes in the same reveal")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sy-card.is-flip.is-match').length") == 4, 5), "the cards are shown grouped at once")
    tv.wait_for_timeout(400)
    check(fid(tv) == "next", "«Next» has the focus after the restart", fid(tv))
    tv.keyboard.press("Enter")
    check(wait(lambda: step() == "intro" and E()["round"] == 4), "OK on the remote -> round 4")
    check(E()["scores"][pid(NAMES[0])] == 3 + 3 + 6, "the scores survived the restart", E()["scores"])

    # ------------------------------------------------------------------ round 4: typos, time runs out, reactions
    check(wait_step("input", 6), "round 4: input")
    A.say(W["phone"]); C.say(W["phone2"]); B.say(W["radio"])
    Ev.tap(T("Ого", "Wow"))
    check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.sy-react').length") >= 1, 4), "a spectator's reaction floats on the TV")
    check(NAMES[4] in tv.evaluate("() => (document.querySelector('.sy-react') || {}).textContent || ''"), "... with the spectator's name")
    wait(lambda: len(S()["ans"]) == 3, 4)
    tv.evaluate("() => { const g = Sy.party.state(); g.endsAt = Date.now() + 1200; }")
    check(wait_step("reveal", 6), "time runs out -> the reveal without Dan's answer")
    check(reveal_done(), "round 4 revealed")
    r = S()["r"]
    check(r["none"] == [pid(NAMES[3])], "Dan has no answer", r["none"])
    check(sorted(r["groups"][0]["members"]) == sorted([pid(NAMES[0]), pid(NAMES[2])]) and r["groups"][0]["typo"], "«%s» = «%s»: a typo forgiven" % (W["phone"], W["phone2"]), r["groups"][0])
    check(tv.evaluate("() => !!TV.current().root.querySelector('.sy-card.is-none')") and re.search(T("нет ответа", "no answer"), field()), "the TV shows «no answer» for Dan")
    check(re.search("≈", tv.evaluate("() => TV.current().root.querySelector('.sy-labels').textContent")), "the TV shows the forms of a typo group (≈)")
    tvshot("10-typo")
    A.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 5), "round 5, the last")

    # ------------------------------------------------------------------ round 5 -> the final
    check(wait_step("input", 6), "round 5: input")
    answer_all({NAMES[0]: W["snow"], NAMES[1]: W["snow"], NAMES[2]: W["winter"], NAMES[3]: W["snow"]})
    check(wait_step("reveal", 6) and reveal_done(), "round 5 revealed")
    r = S()["r"]
    check(r["top"] and r["pts"][pid(NAMES[0])] == 4 and r["pts"][pid(NAMES[1])] == 3 and r["pts"][pid(NAMES[2])] == 0, "the top group: 3 each, +1 for a streak", r["pts"])
    check(wait(lambda: any(re.search(T("^Итоги", "^Results"), b) for b in A.buttons())), "the last round's button says «Results»", A.buttons())
    A.tap(T("^Итоги", "^Results"))
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "the final screen")
    tv.wait_for_timeout(500)
    e = E()
    st = sorted(e["scores"].items(), key=lambda kv: -kv[1])
    w = G()["winners"]
    check(w == [st[0][0]] and G()["wins"].get(st[0][0]) == 1, "the best score wins, the evening's score counts it", (st, w))
    check(NAMES[0] in tv.evaluate("() => TV.current().root.querySelector('.sy-winner-name').textContent"), "the final screen names the winner")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.sy-frow:not(.sy-frow--head)').length") == 4, "the score table lists the 4 players")
    tvshot("11-final")
    explore(tv, "final")
    check(wait(lambda: A.kind() in ("msg", "choice") and re.search(T("Победа", "You won"), A.kicker())), "the winner's phone: victory", A.kicker())
    phshot(A, "p07-final")
    for ph in (B, C, D):
        ph.tap(T("Ещё партия", "Play again"))
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby"), "«Play again» by the phones' majority -> the lobby")
    check(G()["games"] == 1 and G()["tonight"][pid(NAMES[0])] == e["scores"][pid(NAMES[0])], "the evening's score stays in the room")

    # ------------------------------------------------------------------ game 2: pair, no host, the rules from the remote
    tv.wait_for_timeout(300)
    tv_press_id("host")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "the host dialog")
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    idx = [i for i, t in enumerate(labels) if re.search(T("Без ведущего", "No host"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", idx[0] if idx else 0)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => Sy.party.role().id()") is None), "no host now (the TV's host dialog)")
    for n in (NAMES[0], NAMES[2], NAMES[3]):                       # Ben and Eve play, the others watch
        tv_press_id("p-" + pid(n))
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(200)
    Ev.tap(T("Хочу играть", "I want to play"))
    check(wait(lambda: len([p for p in G()["players"].values() if not p.get("watch") and not p.get("gone")]) == 2), "two players (Ben, Eve), three spectators")
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "game rules from the lobby")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Sy.cfg.mode") == "pair", "mode -> Pair")
    check(re.search(T("Цель пары", "Pair goal"), tv.evaluate("() => TV.current().root.querySelector('[data-id=rounds]').textContent")), "in the pair mode the rounds row is the pair goal")
    tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
    tv.wait_for_timeout(300)
    check(re.search(T("в паре", "pair game"), tv.evaluate("() => TV.current().root.textContent")), "the lobby says it is a pair game")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "pair"), "the pair game starts from the remote")
    Bn, Ev_ = phones[NAMES[1]], phones[NAMES[4]]
    check(E()["total"] == 6 and len(E()["seats"]) == 2, "3 matches in 6 rounds")
    # round 1: a match
    check(wait_step("input", 6), "pair round 1")
    Bn.say(W["apple"]); Ev_.say(W["apples"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    check(S()["r"]["kind"] == "match", "a match")
    check(re.search(T("Совпали", "A match"), banner()), "the banner says so", banner())
    check(wait(lambda: any(re.search(T("^Дальше", "^Next"), b) for b in Bn.buttons()) and any(re.search(T("^Дальше", "^Next"), b) for b in Ev_.buttons())), "no host: both phones have «Next»")
    tvshot("12-pair")
    Bn.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 2), "one of two is a majority -> round 2")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.sy-goal-dot.is-on').length") == 1 and re.search("100%", tv.evaluate("() => TV.current().root.querySelector('.sy-pairbox').textContent")), "1 goal dot lit, compatibility 100%")
    # round 2: a miss, a merge voted down
    check(wait_step("input", 6), "pair round 2")
    Bn.say(W["plane"]); Ev_.say(W["train"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    check(S()["r"]["kind"] == "miss", "a miss")
    Bn.tap(T("то же, что", "means the same"))
    Bn.tap("^" + re.escape(W["train"].capitalize()))
    check(wait(lambda: Ev_.kind() == "choice" and re.search(T("одинаковыми", "the same"), Ev_.kicker())), "the other player is asked to vote")
    check(wait(lambda: re.search(T("Ждём решения", "Waiting for a decision"), Bn.kicker())), "the proposer waits", Bn.kicker())
    Ev_.tap(T("Нет, разные", "No, different"))
    check(wait(lambda: not S().get("prop") and len(groups()) == 2), "voted down: still two answers")
    check(re.search(T("Разные", "Different"), tv.evaluate("() => TV.current().root.querySelector('.sy-ann').textContent")), "the TV says they are different")
    Ev_.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 3), "round 3")
    check(re.search("50%", tv.evaluate("() => TV.current().root.querySelector('.sy-pairbox').textContent")), "compatibility 50%")
    # round 3: a merge voted yes -> a match
    check(wait_step("input", 6), "pair round 3")
    Bn.say(W["plane"]); Ev_.say(W["liner"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    Ev_.tap(T("то же, что", "means the same"))
    Ev_.tap("^" + re.escape(W["plane"].capitalize()))
    check(wait(lambda: Bn.kind() == "choice" and re.search(T("одинаковыми", "the same"), Bn.kicker())), "Ben is asked")
    Bn.tap(T("Да, одно", "Yes, the same"))
    check(wait(lambda: S()["r"]["kind"] == "match"), "yes -> counted as a match")
    Bn.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["matches"] == 2), "2 matches")
    # round 4: the third match -> won early
    check(wait_step("input", 6), "pair round 4")
    Bn.say(W["snow"]); Ev_.say(W["snow"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    check(wait(lambda: any(re.search(T("^Итоги", "^Results"), b) for b in Bn.buttons())), "the third match: «Results»", Bn.buttons())
    Bn.tap(T("^Итоги", "^Results"))
    check(wait(lambda: G()["phase"] == "end" and screen(tv) == "final", 8), "won early -> the final screen")
    check(E()["result"] == "won" and E()["played"] == 4 and E()["matches"] == 3, "won: 3 matches in 4 rounds", (E()["result"], E()["played"]))
    check(re.search("75%", tv.evaluate("() => TV.current().root.textContent")), "compatibility 75% on the final screen")
    tvshot("13-pair-final")
    check(wait(lambda: re.search(T("одной волне", "think alike"), Bn.kicker())), "the phones: you think alike", Bn.kicker())
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "«Play again» from the remote")

    # ------------------------------------------------------------------ game 3: chain with a player on the remote
    tv_press_id("opts")
    wait(lambda: screen(tv) == "options")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Sy.cfg.mode") == "chain", "mode -> Chain")
    goto_id(tv, "remote"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Sy.cfg.remote") is True, "a player on the remote: on")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv.wait_for_timeout(300)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.sy-pchip.is-remote')"), "the lobby shows the remote player")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "chain" and "tv" in E()["seats"]), "a chain game: Ben, Eve and the remote")
    check(wait_step("input", 6), "chain round 1")
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.sy-kb')"), 3), "the TV shows the keyboard for the remote player")
    check(fid(tv) and fid(tv).startswith("kb-"), "the keyboard has the focus", fid(tv))
    tvshot("14-keyboard")
    explore(tv, "keyboard")
    Bn.say(W["snow"]); Ev_.say(W["snow"])
    word = W["snow"].lower()
    kb_type(word)
    field_txt = tv.evaluate("() => TV.current().root.querySelector('.sy-kb-field').textContent")
    check(field_txt == "•" * len(word), "the letters are hidden as dots", field_txt)
    check(tv.evaluate("() => Sy.party.state().remoteDraft") == word, "the typed word", tv.evaluate("() => Sy.party.state().remoteDraft"))
    goto_id(tv, "kb-ok"); tv.keyboard.press("Enter")
    check(wait_step("reveal", 6), "the remote answered -> everyone in -> the reveal")
    check(reveal_done() and S()["r"]["full"], "all three the same: perfect sync", groups())
    check(S()["r"]["pts"]["tv"] == 5, "the remote player scores like anyone", S()["r"]["pts"])
    tv_press_id("next")
    check(wait(lambda: step() == "intro" and E()["round"] == 2), "chain round 2")
    p = E()["prompt"]
    check(p["kind"] == "chain" and W["snow"] in p["t"], "the next prompt is built from the matched word", p)
    check(re.search(re.escape(W["snow"]), tv.evaluate("() => TV.current().root.querySelector('.sy-chain').textContent")), "the TV shows the chain")
    tvshot("15-chain")
    check(wait_step("input", 6), "chain round 2: input")
    Bn.say(W["winter"]); Ev_.say(W["rain"])
    kb_type(W["rain2"].lower())
    goto_id(tv, "kb-ok"); tv.keyboard.press("Enter")
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    check(len(groups()) == 3 or S().get("prop"), "three different answers", groups())
    wait(lambda: S().get("prop"), 3)
    if S().get("prop"):                              # the TV's look-alike suggestion: the remote says «Different»
        tv_press_id("diff")
        check(wait(lambda: not S().get("prop")), "«Different» from the remote closes the suggestion")
    tv_press_id("merge")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "«Merge…» from the remote")
    first = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i1 = [i for i, t in enumerate(first) if t.startswith(W["winter"].capitalize())]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i1[0] if i1 else 0)
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen() && /—|is the same/.test(document.querySelector('.tv-dialog').textContent)")), "then the second answer")
    second = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    i2 = [i for i, t in enumerate(second) if t.startswith(W["rain"].capitalize())]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", i2[0] if i2 else 0)
    tv.keyboard.press("Enter")
    check(wait(lambda: len(groups()) == 2 and S()["r"]["kind"] == "match"), "the remote merges two answers at once", groups())
    tv_press_id("next")
    check(wait(lambda: step() == "intro" and E()["round"] == 3), "chain round 3")
    check(E()["chain"][-1] in (W["winter"].capitalize(), W["rain"].capitalize()) and len(E()["chain"]) == 2, "the chain grows", E()["chain"])
    check(wait_step("input", 6), "chain round 3: input")
    Bn.say("qqq"); Ev_.say("zzz")
    tv.keyboard.type("xxx")                          # a real keyboard types for the remote player too
    check(wait(lambda: tv.evaluate("() => Sy.party.state().remoteDraft") == "xxx", 2), "letters from a keyboard", tv.evaluate("() => Sy.party.state().remoteDraft"))
    goto_id(tv, "kb-ok"); tv.keyboard.press("Enter")
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    tv_press_id("next")
    check(wait(lambda: step() == "intro" and E()["round"] == 4), "chain round 4")
    check(E()["chain"] == [] and E()["chainBest"] == 2 and E()["prompt"]["kind"] == "base", "no match broke the chain; the prompt is from the deck again", E()["prompt"])
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and G()["paused"], "Back: the pause menu, the game is paused")
    tvshot("16-pause", layout=False)
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    k = [i for i, t in enumerate(labels) if re.search(T("Закончить", "End this game"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", k[0])
    tv.keyboard.press("Enter")
    tv.wait_for_timeout(300)
    tv.evaluate("() => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[1])")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "final" and G()["phase"] == "end"), "«End this game» -> the results")
    check(re.search(T("лучшая цепочка: 2", "best chain: 2"), tv.evaluate("() => TV.current().root.textContent")), "the final screen shows the best chain")
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")

    # ------------------------------------------------------------------ game 4: meet in the middle
    tv_press_id("opts")
    wait(lambda: screen(tv) == "options")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Sy.cfg.mode") == "hint", "mode -> Meet in the middle")
    goto_id(tv, "remote"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Sy.cfg.remote") is False, "the remote player: off")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "hint"), "a hint game: Ben and Eve")
    check(wait_step("input", 6), "hint try 1")
    Bn.say(W["apple"]); Ev_.say(W["pear"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    r = S()["r"]
    check(r["kind"] == "miss" and r["close"] is not None, "a miss with a closeness", r.get("close"))
    check(tv.evaluate("() => !!TV.current().root.querySelector('.sy-meter')") and re.search("%", banner()), "the TV shows how close they were", banner())
    check(wait(lambda: any(re.search(T("Ещё попытка", "Try again"), b) for b in Bn.buttons())), "the phones: «Try again»", Bn.buttons())
    tvshot("17-hint-miss")
    Bn.tap(T("Ещё попытка", "Try again"))
    check(wait(lambda: step() == "intro" and E()["try"] == 2 and E()["round"] == 1), "try 2 of the same round")
    p = E()["prompt"]
    check(p["kind"] == "hint" and W["apple"] in p["t"] and W["pear"] in p["t"], "the cue narrows: a word between the two answers", p["t"])
    tv.wait_for_timeout(500)
    tvshot("18-hint-try2")
    check(wait_step("input", 6), "try 2: input")
    check(Bn.wait_kind("text") and W["pear"] in Bn.text(), "the phone shows the narrowed cue", Bn.text())
    phshot(Bn, "p08-hint")
    Bn.say(W["fruit"]); Ev_.say(W["fruits"])
    check(wait_step("reveal", 6) and reveal_done(), "revealed")
    check(S()["r"]["kind"] == "match" and S()["r"]["pts"][pid(NAMES[1])] == 3, "a match on try 2: 3 points", S()["r"]["pts"])
    Ev_.tap(T("^Дальше", "^Next"))
    check(wait(lambda: step() == "intro" and E()["round"] == 2 and E()["try"] == 1), "round 2 starts from try 1")
    tv.keyboard.press("Escape")
    wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
    labels = tv.evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
    k = [i for i, t in enumerate(labels) if re.search(T("Выйти в меню", "To the menu"), t)]
    tv.evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", k[0])
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "home"), "«To the menu» from the pause menu")
    sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")
    check(re.search(T("Продолжить", "Continue"), sub), "the game can be continued", sub)
    browser.close()


if __name__ == "__main__":
    main()
