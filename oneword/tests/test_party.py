#!/usr/bin/env python3
"""«Одно слово» / One Word end to end: a real hub on 127.0.0.1:8986 (en) / 8987 (ru) with a temporary state
(ONEWORD_HUB=cs runs the C# hub of the .tpk shell instead, ONEWORD_HUB=lg the LG service hub), the TV page over HTTP as
in the shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch) that write the story.

  Game 1 · «Classic», 3 players + a spectator, a host on a phone, one word a turn
    lobby: QR, a spectator, the host changes the rules and starts · the intro: the genre and its opening in the book ·
    turns: the writer's phone (the story so far, the field, punctuation keys), the others' reactions, a word that is
    too long / two words / a rude one refused, a key types a comma, the word types out on the TV in its author's
    colour, a phone reload, «Skip the turn» from the remote (a filler word), «New paragraph», the host calls the last
    turn · reading: the words light up one by one, the host's «Next» · the title (a rude one refused), the title vote,
    the best word · the final: the story kept on the hub (QR, /story/ID, the phones' button, the page), «Stories»,
    «Another story» by the phones' majority
  Game 2 · «Secret words», 3 players, no host, up to two words a turn: secret words only on the phones (not in the TV
    DOM), an inflected secret word counts, the guesses (right guesses, a sneaky author), the scores
  Game 3 · «Consequences» with a player on the remote and the keyword twist: the folded sheet (only the last word on
    the TV and the phones), the remote's keyboard, «Last turn» from the remote, the sheet unfolds, «natural?» votes
  Game 4 · «Rhymes», 2 players, a 10 s timer: a rhyme +1 (♪ on the TV), a real time-out («…»), a TV restart mid-turn,
    reading aloud with a voice (speechSynthesis stub: the sentences spoken, the words lit by the boundaries), «End the
    story» from the pause menu, «To the menu» -> «Continue»

    python3 tests/test_party.py
"""
import json, os, re, sys, tempfile, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="oneword-hub-")
NAMES = T(["Аня", "Боря", "Вика", "Ева"], ["Anna", "Ben", "Cara", "Eve"])
CFG = {"mode": "classic", "per": 1, "laps": 3, "timer": 15, "onTimeout": "filler", "genres": None, "starter": True, "keyword": False,
       "family": True, "remote": False, "voice": True}
RUDE = T("ху" + "йня", "fu" + "ck")
BIGGEST = [0, ""]

# a speechSynthesis stand-in (Game 4): voices for both languages; speak() fires start, a boundary per word, end
FAKE_SPEECH = """
if (localStorage.getItem('test.fakeSpeech') === '1') {
  window.__spoken = [];
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: function () { return [{ lang: 'ru-RU', name: 'Fake RU', localService: true }, { lang: 'en-GB', name: 'Fake EN', localService: true }]; },
    cancel: function () { window.__cancelled = (window.__cancelled || 0) + 1; },
    speak: function (u) {
      window.__spoken.push(u.text);
      setTimeout(function () { if (u.onstart) u.onstart({}); }, 20);
      var re = /[^\\s]+/g, m, t = 60;
      while ((m = re.exec(u.text)) !== null) { (function (ci) { setTimeout(function () { if (u.onboundary) u.onboundary({ name: 'word', charIndex: ci }); }, t); })(m.index); t += 90; }
      setTimeout(function () { if (u.onend) u.onend({}); }, t + 40);
    }
  } });
}
"""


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
    check(0 < BIGGEST[0] < 16 * 1024, "every message from the TV to the hub fits the hubs' limits",
          "%d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    print("    biggest message from the TV: %d bytes (%s)" % (BIGGEST[0], BIGGEST[1]))
    sys.exit(summary())


def measure(page):
    def on_request(r):
        body = r.post_data_buffer
        if body and "/api/rooms/" in r.url and not r.url.endswith("/story") and len(body) > BIGGEST[0]:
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
        return self.page.evaluate(js, arg) if arg is not None else self.page.evaluate(js)

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('input.input')) return 'text'; if (v.querySelector('.opts')) return 'choice'; if (v.querySelector('.msg')) return 'msg'; return 'other'; }")

    def kicker(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => (document.querySelector('#view') || {}).textContent || ''")

    def pocket(self):
        return self.ev("() => Array.from(document.querySelectorAll('#view .pocket .pw')).map(x => [x.textContent, x.classList.contains('done')])")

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

    def key(self, label):
        self.page.locator("#view .keys .key", has_text=label).first.tap()

    def say(self, word, timeout=8, keys=()):
        """type into the text field (then tap the punctuation keys) and send it"""
        if not self.wait_kind("text", timeout):
            check(False, "phone %s: the text field is there" % self.name, (self.kind(), self.body()[:120]))
            return False
        for attempt in range(4):
            try:
                self.page.fill("#view input.input", word, timeout=2000)
                for k in keys:
                    self.key(k)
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
    tv_ctx.add_init_script("if (!localStorage.getItem('tv.oneword.cfg')) localStorage.setItem('tv.oneword.cfg', %s);" % json.dumps(json.dumps(CFG)))
    tv_ctx.add_init_script(FAKE_SPEECH)
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    measure(tv)
    URL = ("%s/index.html?" + LANGQ + "hub=%s") % (serve_static(os.path.dirname(SRC)), HUB)
    state = {"tv": tv}

    def TVp():
        return state["tv"]

    def G():
        return TVp().evaluate("Ow.party.state()")

    def E():
        return TVp().evaluate("Ow.party.state().E")

    def S():
        return TVp().evaluate("Ow.party.state().step")

    def pid(n):
        g = G()
        for k, p in g["players"].items():
            if p["name"] == n:
                return k
        return None

    def name_of(p):
        return "remote" if p == "tv" else G()["players"][p]["name"]

    def step():
        g = G()
        return g["step"]["k"] if g and g.get("step") else None

    def wait_step(k, timeout=12):
        ok = wait(lambda: step() == k, timeout)
        if not ok:
            print("    waiting for step %s, now %s" % (k, step()))
        return ok

    def story():
        return TVp().evaluate("OneWord.text(Ow.party.state().E.tokens)")

    def book():
        return TVp().evaluate("() => { const t = TV.current().root.querySelector('.ow-page .ow-text'); return t ? t.textContent : ''; }")

    def tvtext():
        return TVp().evaluate("() => TV.current().root.textContent")

    def tvshot(name, layout=True, pause=400):
        t = TVp()
        shot(t, name, pause)
        if layout:
            o, s = overflow(t), small_text(t)
            check(not o and not s, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], s[:3]))
            clip = t.evaluate("""() => { const root = TV.current().root, bad = [];
              const h = root.querySelector('.tv-hints'); if (!h) return bad; const limit = h.getBoundingClientRect().top;
              root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.parentElement && el.parentElement.closest('.tv-scroll, .ow-page, .ow-cover-text'))) return;
                const r = el.getBoundingClientRect();
                if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
              return bad; }""")
            check(not clip, "layout %s: content does not run into the key hints" % name, clip[:3])

    def phshot(ph, name):
        ph.page.screenshot(path=os.path.join(SHOTS, name + ".png"))

    def tv_press_id(data_id):
        ok = goto_id(TVp(), data_id)
        check(ok, "TV: focus reaches [%s] by arrows" % data_id, fid(TVp()))
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def dialog_pick(pattern):
        wait(lambda: TVp().evaluate("() => TV.dialogOpen()"))
        labels = TVp().evaluate("() => Array.from(document.querySelectorAll('.tv-dialog .tv-btn')).map(b => b.textContent)")
        k = [i for i, t in enumerate(labels) if re.search(pattern, t)]
        check(k, "the dialog has /%s/" % pattern, labels)
        TVp().evaluate("(i) => TV.focus(document.querySelectorAll('.tv-dialog .tv-btn')[i])", k[0] if k else 0)
        TVp().keyboard.press("Enter")
        TVp().wait_for_timeout(250)

    def whose():
        s = S()
        return s["pid"] if s and s.get("k") == "turn" else None

    def write(word, keys=(), expect=True):
        """the player whose turn it is writes `word`; waits for the next turn (or the end)"""
        p = whose()
        if not p:
            check(False, "a turn to write «%s»" % word, step())
            return None
        n0 = S()["n"]
        if p == "tv":
            kb_type(word)
        else:
            phones[name_of(p)].say(word, keys=keys)
        if expect:
            ok = wait(lambda: S() is None or S()["n"] != n0, 6)
            if not ok:
                check(False, "the turn of %s with «%s» goes on" % (name_of(p), word), S())
        return p

    def kb_type(text):
        for ch in text:
            kid = {" ": "kb-sp", ".": "kb-p0", ",": "kb-p1", "!": "kb-p2", "?": "kb-p3"}.get(ch, "kb-" + ch.lower())
            if not goto_id(TVp(), kid):
                TVp().keyboard.press("ArrowUp")           # the test's path-finder can swing between the wide keys; a person goes up first
                if not goto_id(TVp(), kid):
                    check(False, "the remote keyboard has «%s»" % ch, fid(TVp()))
            TVp().keyboard.press("Enter")
        goto_id(TVp(), "kb-sp")
        check(goto_id(TVp(), "kb-ok"), "the remote reaches «Done»", fid(TVp()))
        TVp().keyboard.press("Enter")

    def leaks(words):
        """secret words that show on the TV as whole words, though they are not (yet) in the story itself"""
        txt, st_ = tvtext().lower(), story().lower()
        return [w for w in words if re.search(r"\b%s\b" % re.escape(w.lower()), txt) and not re.search(r"\b%s\b" % re.escape(w.lower()), st_)]

    def secret_words():
        return [s["w"] for l in E()["secrets"].values() for s in l]

    # ================================================================== game 1: classic
    tv.goto(URL)
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    wait(lambda: re.search("Hub online|Хаб на связи", hubchip(tv)))
    tvshot("01-home")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "lobby"), "OK on Play opens the lobby")
    code = wait(lambda: G() and G().get("code"))
    check(code and len(code) == 4, "a room code", code)
    check(tv.evaluate("() => !!TV.current().root.querySelector('.ow-qr svg')"), "the lobby shows a QR code")
    phones = {}
    for n in NAMES:
        phones[n] = Phone(browser, iphone, n)
        phones[n].join(code)
    check(wait(lambda: len(G()["players"]) == 4), "4 phones joined", len(G()["players"]))
    A, B, C, Ev = [phones[n] for n in NAMES]
    Ev.tap(T("смотреть", "only want to watch"))
    check(wait(lambda: G()["players"][pid(NAMES[3])].get("watch")), "a phone switches itself to spectator")
    A.tap(T("Стать ведущим", "Become the host"))
    check(wait(lambda: tv.evaluate("() => Ow.party.role().id()") == pid(NAMES[0])), "a phone becomes the host")
    check(wait(lambda: A.kind() == "choice" and re.search(T("ведущий", "host"), A.kicker(), re.I)), "the host's phone: the rules and «Start»", A.kicker())
    phshot(A, "p01-host-lobby")
    A.tap(T("Время: 15", "Time: 15"))
    check(wait(lambda: tv.evaluate("() => Ow.cfg.timer") == 20), "the host changes the time from the phone (15 -> 20 s)")
    tv.wait_for_timeout(300)
    check(re.search(T("20 с на ход", "20 s a turn"), tvtext()), "the TV lobby shows the new rules")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.ow-pchip.is-watch').length") == 1 and
          tv.evaluate("() => TV.current().root.querySelectorAll('.ow-pchip.is-host').length") == 1, "the lobby marks the spectator and the host")
    tvshot("02-lobby")
    explore(tv, "lobby")
    A.tap(T("Начать игру", "Start game"))
    check(wait(lambda: screen(tv) == "game" and step() == "intro"), "the host starts the game from the phone -> the intro")
    e = E()
    check(len(e["seats"]) == 3 and pid(NAMES[3]) not in e["seats"] and e["total"] == 9 and G()["opts"]["timer"] == 20, "3 writers, 9 turns, 20 s; the spectator has no seat", (e["seats"], e["total"]))
    check(e["starter"] and e["genre"], "a genre and its opening", (e["genre"], e["starter"]))
    check(wait(lambda: e["starter"].split(" ")[0] in book()), "the opening is in the book", book())
    check(tv.evaluate("() => !!TV.current().root.querySelector('.ow-genrecard')"), "the TV shows the genre card")
    tvshot("03-intro")
    check(wait(lambda: A.kind() == "msg" and re.search(T("История начинается", "The story begins"), A.kicker())), "the phones: the story begins", A.kicker())

    # ------------------------------------------------------------------ turns
    check(wait_step("turn", 10), "after the intro: the first turn")
    w1 = phones[name_of(whose())]
    others = [phones[n] for n in NAMES[:3] if phones[n] is not w1]
    check(w1.wait_kind("text"), "the writer gets the text field")
    last_start = e["starter"].split(" ")[-1]
    check(last_start in w1.text(), "the field comes with the last words of the story", w1.text())
    check(w1.ev("() => document.querySelectorAll('#view .keys .key').length") == 7, "seven keys: . , ! ? — … and «New paragraph»")
    check(w1.ev("() => document.querySelector('#view input.input').getAttribute('autocapitalize')") == "off", "no automatic capitals on the phone")
    phshot(w1, "p02-turn")
    check(all(o.wait_kind("choice") for o in others), "the others get reactions while waiting")
    check(any(re.search(T("Пишет", "is writing"), o.kicker()) for o in others), "… and who is writing", [o.kicker() for o in others])
    phshot([o for o in others if o is not A][0], "p03-wait")
    check(Ev.wait_kind("choice") and re.search(T("зритель", "spectator"), Ev.kicker(), re.I), "the spectator's phone: reactions", Ev.kicker())
    check(tv.evaluate("() => !!TV.current().root.querySelector('.ow-writer .ow-timer-num')"), "the TV: the writer with the timer")
    w1.say(T("два слова", "two words"))
    check(wait(lambda: re.search(T("Слишком много", "Too many"), w1.kicker()) and w1.kind() == "text"), "two words in the one-word mode: refused, the field again", w1.kicker())
    w1.say(RUDE)
    check(wait(lambda: re.search(T("Семейный", "Family"), w1.kicker())), "a rude word: refused in the family mode", w1.kicker())
    check(RUDE not in story(), "… and not in the story")
    p1 = write(T("пингвин", "penguin"), keys=(",",))
    check(T("пингвин,", "penguin,") in story(), "a key typed the comma after the word", story()[-60:])
    check(wait(lambda: T("пингвин", "penguin") in book(), 4), "the word types out in the book")
    col = tv.evaluate("() => { const s = Array.from(TV.current().root.querySelectorAll('.ow-page .ow-w')).filter(x => x.textContent.toLowerCase().indexOf(%s) === 0)[0]; return s ? getComputedStyle(s).borderBottomColor : ''; }" % json.dumps(T("пингвин", "penguin")))
    check(col and col != "rgba(0, 0, 0, 0)", "the word is underlined in its author's colour", col)
    Ev.tap(T("Ха-ха", "Ha-ha"))
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.ow-react').length") >= 1), "a spectator's reaction flies onto the TV")
    w2 = phones[name_of(whose())]
    w2.reopen(code)
    check(w2.wait_kind("text", 10), "a reloaded phone gets its turn back")
    tvshot("04-turn")
    write(T("который", "who"))
    n_before = len(E()["tokens"])
    tv_press_id("skip")
    check(wait(lambda: len(E()["tokens"]) > n_before and E()["tokens"][-1].get("a")), "«Skip the turn» from the remote: the TV adds a filler word", E()["tokens"][-1])
    check(wait(lambda: re.search(T("Время вышло", "Time's up"), tv.evaluate("() => TV.current().root.querySelector('.ow-ann').textContent"))), "… and says so")
    write(T("конец", "end"), keys=(".", T("Абзац", "New para")))
    write(T("утром", "morning"))
    check(re.search(T("конец\\.\n\nУтром", "end\\.\n\nMorning"), story()), "«New paragraph» starts a paragraph; a capital after it", story()[-40:])
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.ow-page .ow-para').length") >= 2, "the book has two paragraphs")
    ha = phones[NAMES[0]]
    if whose() == pid(NAMES[0]):
        write(T("он", "he"))
    check(ha.wait_kind("choice") and any(re.search(T("последний", "the last"), b) for b in ha.buttons()), "the host's phone: «Make the next turn the last»", ha.buttons())
    ha.tap(T("последний", "the last"))
    check(wait(lambda: E()["total"] == E()["turn"] + 1), "the host called the last turn")
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelector('.ow-turnno').classList.contains('is-last')")), "the TV shows the last turn")
    write(T("улетел", "flew"), keys=("!",))
    check(wait_step("read", 6), "after the last turn: reading")
    tv.wait_for_timeout(2200)
    lit = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ow-w.is-now')).map(x => x.textContent)")
    check(len(lit) == 1, "reading: one word lights up", lit)
    tv.wait_for_timeout(900)
    lit2 = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ow-w.is-now')).map(x => x.textContent)")
    check(lit2 and lit2 != lit, "… and the light moves on (karaoke without a voice)", (lit, lit2))
    check(tv.evaluate("() => !!TV.current().root.querySelector('.ow-eq') && !TV.current().root.querySelector('.ow-eq.is-voice')"), "no voice here: the TV says so")
    tvshot("05-read")
    check(B.wait_kind("msg") and re.search(T("Слушаем", "Listen"), B.kicker()), "the phones: listen to the story", B.kicker())
    ha.tap(T("^Дальше", "^Next"))
    check(wait_step("title", 6), "the host's «Next» -> the titles")
    B.say(T("Полная " + RUDE, "Total " + RUDE))
    check(wait(lambda: re.search(T("Семейный", "Family"), B.kicker())), "a rude title: refused", B.kicker())
    titles = {NAMES[0]: T("Пингвин в архиве", "The penguin in the archive"), NAMES[1]: T("Полёт", "The flight"), NAMES[2]: T("Тайна", "The secret")}
    for n, t in titles.items():
        phones[n].say(t)
    check(wait_step("vtitle", 6), "everyone wrote a title -> the vote")
    tvshot("06-vtitle")
    check(A.wait_kind("choice") and titles[NAMES[0]] not in A.buttons() and titles[NAMES[1]] in A.buttons(), "a phone votes for the others' titles only", A.buttons())
    phshot(A, "p04-vote")
    A.tap("^" + re.escape(titles[NAMES[1]]) + "$"); B.tap("^" + re.escape(titles[NAMES[2]]) + "$"); C.tap("^" + re.escape(titles[NAMES[1]]) + "$")
    check(wait_step("vword", 6), "the title is chosen -> the best word")
    check(G()["titleWin"] == titles[NAMES[1]], "the title with the most votes wins", G()["titleWin"])
    cands = S()["list"]
    check(2 <= len(cands) <= 6 and tv.evaluate("() => TV.current().root.querySelectorAll('.ow-w.is-cand').length") == len(cands), "2–6 candidates, outlined in the book", cands)
    tvshot("07-vword")
    for ph in (A, B, C):
        ph.wait_kind("choice")
        ph.page.locator("#view .opts .btn").first.tap()
    check(wait(lambda: screen(tv) == "final" and G()["phase"] == "end", 8), "the votes are in -> the final screen")
    best = G()["best"]
    check(best and best["w"], "a best word", best)
    check(wait(lambda: G()["final"]["up"] == "ok" and G()["final"]["url"], 8), "the story is kept on the hub", G()["final"])
    f = G()["final"]
    check(re.search(r"/story/[a-z0-9]{6}$", f["url"]), "a short link /story/ID", f["url"])
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.ow-qr--keep svg')")), "the final screen shows its QR code")
    check(titles[NAMES[1]] in tvtext(), "the final screen shows the title")
    tvshot("08-final")
    explore(tv, "final")
    got = json.loads(urllib.request.urlopen(HUB + "/api/stories/" + f["id"], timeout=5).read())
    st = got["story"]
    check(st["title"] == titles[NAMES[1]] and len(st["authors"]) == 3 and st["lang"] == LANG and st["best"]["word"] == best["w"], "the kept story: title, authors, language, best word", {k: st[k] for k in ("title", "lang", "best")})
    check("".join(p[0] for para in st["paras"] for p in para).replace("\n", "") == story().replace("\n", ""), "the kept story has the same text")
    check(wait(lambda: B.ev("() => { const a = document.querySelector('#view a.linkbtn'); return a ? a.href : ''; }") == f["url"]), "the phones: «Open the story» with the link")
    phshot(B, "p05-final")
    sp = B.ctx.new_page()
    watch(sp, "story-page")
    sp.goto(f["url"])
    check(wait(lambda: sp.evaluate("() => (document.querySelector('.book h1') || {}).textContent") == titles[NAMES[1]]), "the story page opens on a phone")
    sp.screenshot(path=os.path.join(SHOTS, "p06-story-page.png"), full_page=True)
    sp.close()
    tv_press_id("shelf")
    check(wait(lambda: screen(tv) == "stories") and tv.evaluate("() => TV.current().root.querySelectorAll('.ow-spine').length") == 1, "«Stories»: the story is on the shelf")
    tvshot("09-stories")
    tv.keyboard.press("Enter")
    check(wait(lambda: screen(tv) == "story") and tv.evaluate("() => !!TV.current().root.querySelector('.ow-qr--side svg')"), "… it opens with its QR code")
    tvshot("10-story")
    tv.keyboard.press("Escape"); tv.wait_for_timeout(200); tv.keyboard.press("Escape")
    check(wait(lambda: screen(tv) == "final"), "back to the final screen")
    for ph in (B, C):
        ph.tap(T("Ещё история", "Another story"))
    check(wait(lambda: screen(tv) == "lobby" and G()["phase"] == "lobby"), "«Another story» by the phones' majority -> the lobby")

    # ================================================================== game 2: secret words
    tv.wait_for_timeout(300)
    tv_press_id("host")
    dialog_pick(T("Без ведущего", "No host"))
    check(wait(lambda: tv.evaluate("() => Ow.party.role().id()") is None), "no host now (the TV's host dialog)")
    tv_press_id("opts")
    check(wait(lambda: screen(tv) == "options"), "game rules from the lobby")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.mode") == "secret", "mode -> Secret words")
    goto_id(tv, "per"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.per") == 2, "each turn -> up to 2 words")
    check(re.search(T("в режиме есть свои", "the mode has its own"), tv.evaluate("() => TV.current().root.querySelector('[data-id=keyword]').textContent")), "the keyword row is off in this mode")
    tvshot("11-options")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "secret"), "a secret-words game")
    sec = E()["secrets"]
    check(all(len(sec[pid(n)]) == 2 for n in NAMES[:3]), "two secret words for each writer", sec)
    check(wait(lambda: [w for w, d in A.pocket()] == [s["w"] for s in sec[pid(NAMES[0])]]), "each phone shows its own two secret words", A.pocket())
    phshot(A, "p07-secret-intro")
    leak = leaks(secret_words())
    check(not leak, "the secret words are nowhere on the TV", leak)
    check(wait_step("turn", 10), "the first turn")
    used = {}
    FILL = T(["а потом", "все вместе", "пошли домой", "очень тихо", "и вдруг", "под столом", "кто-то храпел", "долго-долго", "вот так"],
             ["and then", "all together", "went home", "very quietly", "and suddenly", "under beds", "someone snored", "for ages", "the end"])
    for i in range(9):
        p = whose()
        if not p:
            break
        mine = [s for s in E()["secrets"][p] if s["used"] < 0]
        if i < 4 and mine and p not in used:
            used[p] = mine[0]["w"]
            word = mine[0]["w"] if " " in mine[0]["w"] else mine[0]["w"]
            write(T("и ", "and ") + word if " " not in word else word)
            check(any(s["w"] == used[p] and s["used"] >= 0 for s in E()["secrets"][p]), "%s slipped in «%s» (+1)" % (name_of(p), used[p]))
            ph = phones[name_of(p)]
            check(wait(lambda: [d for w, d in ph.pocket() if w == used[p]] == [True]), "… their phone strikes it through", ph.pocket())
        else:
            write(FILL[i])
        if i == 1:
            low = book().lower()
            unused = [w for w in secret_words() if w not in used.values()]
            leak = leaks(unused)
            check(not leak, "secrecy: the words nobody has used yet are not on the TV", leak)
            tvshot("12-secret-turn")
    check(wait_step("read", 8), "the story is over -> reading")
    tv_press_id("next")
    check(wait_step("guess", 6), "«Next» from the remote: whose secret word?")
    tv.wait_for_timeout(300)
    s = S()
    check(len(s["items"]) == len(used), "one question per used secret word", (s["items"], used))
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.ow-w.is-hl').length") == 1, "the word is marked in the book")
    tvshot("13-guess")
    scores0 = dict(E()["scores"])
    for k in range(len(s["items"])):
        it = S()["items"][S()["i"]]
        owner = it["pid"]
        voters_ = [n for n in NAMES[:3] if pid(n) != owner]
        check(phones[name_of(owner)].wait_kind("msg") and re.search(T("твоё слово", "your word"), phones[name_of(owner)].kicker()), "the author's phone: keep quiet", phones[name_of(owner)].kicker())
        phones[voters_[0]].tap("^" + re.escape(name_of(owner)) + "$")          # right
        wrong = [n for n in NAMES[:3] if n != voters_[1] and pid(n) != owner][0]
        phones[voters_[1]].tap("^" + re.escape(wrong) + "$")                     # wrong
        check(wait(lambda: S() and S().get("shown")), "all voted -> the answer")
        r = S()["res"]
        check(r["right"] == [pid(voters_[0])] and r["sneaky"], "one right guess of two: +1 to the guesser, +1 to the author", r)
        if k == 0:
            tvshot("14-guess-result")
            phshot(phones[voters_[0]], "p08-guess-result")
        n0 = S()["n"]
        wait(lambda: not S() or S()["n"] != n0, 6)
    check(wait_step("title", 8), "the guesses are over -> the titles")
    tv_press_id("next")
    check(wait(lambda: step() in ("vword", None) or screen(tv) == "final"), "«Next» from the remote skips the titles (the TV's own title)")
    if step() == "vword":
        tv_press_id("next")
    check(wait(lambda: screen(tv) == "final"), "the final screen")
    check(tv.evaluate("() => TV.current().root.querySelectorAll('.ow-frow').length") == 3, "the final screen has the scores")
    tvshot("15-final-scores")
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "«Another story» from the remote")

    # ================================================================== game 3: consequences + the remote + keyword
    tv_press_id("opts")
    wait(lambda: screen(tv) == "options")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.mode") == "nonsense", "mode -> Consequences")
    goto_id(tv, "keyword"); tv.keyboard.press("Enter")
    goto_id(tv, "remote"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.keyword && Ow.cfg.remote"), "the keyword twist and a player on the remote: on")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv_press_id("p-" + pid(NAMES[2]))
    dialog_pick(T("зрителем", "spectator"))
    check(wait(lambda: G()["players"][pid(NAMES[2])]["watch"]), "the TV makes a player a spectator")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "nonsense" and "tv" in E()["seats"] and len(E()["seats"]) == 3), "A, B and the remote write consequences")
    check("tv" not in E()["secrets"] and len(E()["secrets"][pid(NAMES[0])]) == 1, "one keyword for each phone, none for the remote")
    check(wait_step("turn", 10), "the first turn")
    sentences = [T("жила-была синяя корова", "a blue cow lived in a shed"), T("потом пришёл дождь", "then the rain came"), T("все смеялись", "everyone laughed"),
                 T("кот ушёл домой", "the cat went home"), T("конец", "the end")]
    kw = E()["secrets"][pid(NAMES[1])][0]["w"]
    made = []
    for i in range(5):
        p = whose()
        if not p:
            break
        text = sentences[i]
        if p == pid(NAMES[1]) and not [x for x in made if kw in x]:
            text = T("там был ", "there was a ") + kw
        if i >= 1:
            prev_last = [t for t in E()["tokens"] if t["k"] == "w"][-1]["t"]
            if p != "tv":
                ph = phones[name_of(p)]
                check(ph.wait_kind("text") and prev_last in ph.text() and not any(w in ph.text() for w in made[0].split(" ")[:2] if len(w) > 3), "the writer sees only the last word: «%s»" % prev_last, ph.text())
                if i == 1:
                    phshot(ph, "p09-folded")
            if i == 2:
                check(tv.evaluate("() => TV.current().root.querySelector('.ow-book').classList.contains('is-folded')") and
                      max(made[0].split(" ")[:-1], key=len).lower() not in tv.evaluate("() => TV.current().root.querySelector('.ow-folded').textContent").lower(), "the TV keeps the sheet folded")
                tvshot("16-folded")
        if p == "tv":
            check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.ow-kb')")), "the remote's turn: the keyboard on the TV")
            tvshot("17-keyboard")
        made.append(text)
        write(text)
        if i == 2:
            tv_press_id("last")
            check(wait(lambda: E()["total"] == E()["turn"] + 1), "«Last turn» from the remote")
    check(wait_step("read", 8), "the sheet is full -> reading")
    tv.wait_for_timeout(1500)
    check(not tv.evaluate("() => TV.current().root.querySelector('.ow-book').classList.contains('is-folded')") and made[0].split(" ")[1] in book().lower(), "the sheet unfolds", book()[:80])
    tvshot("18-unfolded")
    tv_press_id("next")
    usedk = [s for l in E()["secrets"].values() for s in l if s["used"] >= 0]
    if usedk:
        check(wait_step("natural", 6), "a keyword was used -> «natural?»")
        owner = S()["items"][0]["pid"]
        voter = [n for n in NAMES[:2] if pid(n) != owner][0]
        check(phones[voter].wait_kind("choice"), "the other phone votes")
        phshot(phones[voter], "p10-natural")
        phones[voter].tap(T("Да", "Yes"))
        check(wait(lambda: S() and S().get("shown") and S()["res"]["ok"]), "«yes» -> natural, +2", S() and S().get("res"))
        tvshot("19-natural")
    else:
        check(False, "B used the keyword", E()["secrets"])
    check(wait_step("title", 8), "then the titles")
    tv_press_id("next")
    wait(lambda: step() == "vword" or screen(tv) == "final")
    if step() == "vword":
        tv_press_id("next")
    check(wait(lambda: screen(tv) == "final"), "the final screen")
    tv_press_id("again")
    check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")

    # ================================================================== game 4: rhymes, a real time-out, a restart, a voice
    tv_press_id("opts")
    wait(lambda: screen(tv) == "options")
    goto_id(tv, "mode"); tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.mode") == "rhyme", "mode -> Rhymes")
    goto_id(tv, "timer")
    for _ in range(6):
        if tv.evaluate("() => Ow.cfg.timer") == 10:
            break
        tv.keyboard.press("Enter")
    check(tv.evaluate("() => Ow.cfg.timer") == 10 and re.search(T("30 с", "30 s"), tv.evaluate("() => TV.current().root.querySelector('[data-id=timer]').textContent")), "a 10 s timer: 30 s for a line")
    goto_id(tv, "remote"); tv.keyboard.press("Enter")
    goto_id(tv, "starter"); tv.keyboard.press("Enter")
    check(not tv.evaluate("() => Ow.cfg.remote") and not tv.evaluate("() => Ow.cfg.starter"), "no remote player, a blank page")
    tv.keyboard.press("Escape")
    wait(lambda: screen(tv) == "lobby")
    tv.evaluate("() => localStorage.setItem('test.fakeSpeech', '1')")
    tv_press_id("start")
    check(wait(lambda: screen(tv) == "game" and E()["opts"]["mode"] == "rhyme" and len(E()["seats"]) == 2 and not E()["tokens"]), "two poets, a blank page")
    check(wait_step("turn", 10), "the first line")
    write(T("Жил на свете рыжий кот", "There once was a cat in a hat"))
    p2 = whose()
    check(T("Рифма", "Rhyme") in phones[name_of(p2)].kicker() + phones[name_of(p2)].text() or phones[name_of(p2)].wait_kind("text"), "the second poet rhymes with the line before")
    check(T("рыжий кот", "in a hat") in phones[name_of(p2)].text(), "… and sees it", phones[name_of(p2)].text())
    phshot(phones[name_of(p2)], "p11-rhyme")
    write(T("широко открыв свой рот", "who sat on a very flat mat"))
    check(E()["scores"][p2] == 1 and len(E()["rhymes"]) == 1, "a rhyme: +1", E()["rhymes"])
    check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.ow-w.is-rhyme').length") == 1), "♪ on the rhyming word")
    check(wait(lambda: re.search(T("Рифма", "rhyme"), tv.evaluate("() => TV.current().root.querySelector('.ow-ann').textContent"), re.I)), "the TV announces the rhyme")
    tvshot("20-rhyme")
    n0 = S()["n"]
    t0 = time.time()
    check(wait(lambda: S()["n"] != n0, 40), "nobody writes: the timer runs out")
    check(E()["tokens"][-2]["t"] == "…" and 29 <= time.time() - t0 <= 37, "… and the TV writes «…» for the line (after 30 s)", (E()["tokens"][-3:], time.time() - t0))
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    check(re.search(T("Продолжить", "Continue"), tv.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "a TV restart: «Continue the story»")
    tv_press_id("play")
    check(wait(lambda: screen(tv) == "game" and step() == "turn", 10), "… back to the same turn")
    check(wait(lambda: T("рыжий кот", "in a hat") in book()), "the book is back as it was", book())
    write(T("он гулял по крыше", "he went for a walk"))
    tv.keyboard.press("Escape")
    dialog_pick(T("Закончить историю", "End the story"))
    dialog_pick(T("^Да$", "^Yes$"))
    check(wait_step("read", 6), "«End the story» from the pause menu -> reading")
    check(wait(lambda: tv.evaluate("() => !!TV.current().root.querySelector('.ow-eq.is-voice')"), 4), "a voice for the language: the TV reads aloud")
    check(wait(lambda: len(tv.evaluate("window.__spoken || []")) >= 3, 8), "the poem is spoken line by line", tv.evaluate("window.__spoken"))
    spoken = tv.evaluate("window.__spoken")
    check(T("Жил на свете рыжий кот", "There once was a cat in a hat") in spoken[0], "… the words as written", spoken)
    check(wait_step("title", 12), "the reading ends by itself -> the titles")
    tv.keyboard.press("Escape")
    dialog_pick(T("Выйти в меню", "To the menu"))
    check(wait(lambda: screen(tv) == "home"), "«To the menu» from the pause menu")
    sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")
    check(re.search(T("Продолжить", "Continue"), sub), "the story can be continued", sub)
    browser.close()


if __name__ == "__main__":
    main()
