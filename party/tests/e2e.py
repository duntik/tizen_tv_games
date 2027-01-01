#!/usr/bin/env python3
"""End-to-end test of the relay: 1 TV host page (file://) + 3 emulated phones.
Run:  python3 tests/e2e.py        (starts its own hub on port 8791)
[11] covers languages (1.3.0): room.lang, ?l= in the join link, the phone page in English and Russian."""
import json, os, signal, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8791)   # override to run beside other hubs
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-e2e-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
PHASE = ["start"]
SERVER = [None]


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra and not cond) else ""), flush=True)
    return bool(cond)


def start_server(*extra):
    # PARTY_SERVER_CMD="dotnet shell/test/bin/Release/net8.0/HubTest.dll {port} party" tests another hub
    # implementation (the C# one inside the TV shell); it keeps no state file, so [8] is expected to differ.
    alt = os.environ.get("PARTY_SERVER_CMD")
    if alt:
        cmd = alt.replace("{port}", str(PORT)).replace("{state}", STATE).split()
    else:
        cmd = [sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT),
               "--state", STATE, "--no-packs"] + list(extra)
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    raise RuntimeError("server did not start")


def api(method, path, body=None, timeout=5):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(HUB + path, data=data, method=method, headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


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
        if m.type == "error":
            console_errors.append((PHASE[0], name, m.text))
    page.on("console", on_console)
    page.on("pageerror", lambda e: console_errors.append((PHASE[0], name, "PAGEERROR " + str(e))))


def shot(page, name):
    page.wait_for_timeout(350)
    page.screenshot(path=os.path.join(SHOTS, name + ".png"))


def lang_section(browser, pw, server):
    """[11] languages (1.3.0): room.lang on the hub, the join link, the phone page in English and Russian,
    the TV switching language on a resume, tvkit's TV.lang driving party.js. Returns the hub process."""
    print("\n[11] languages (1.3.0): room.lang, ?l= in the join link, the phone page in English and Russian")
    iphone = pw.devices["iPhone 13"]
    PHASE[0] = "kill"                         # [9] left a hub without a state file: start a normal one
    server.send_signal(signal.SIGKILL); server.wait()
    server = SERVER[0] = start_server()
    PHASE[0] = "lang"

    # --- the hub API
    st, j = api("GET", "/health")
    check(j.get("version") == "1.5.0", "hub reports 1.5.0", j.get("version"))
    check(j.get("langs") == ["en", "ru"], "/health lists langs [en, ru]", j.get("langs"))
    st, en = api("POST", "/api/rooms", {"game": "lang-api", "title": "Quiz", "lang": "en"})
    check(st == 200 and en["room"].get("lang") == "en", "create_room with lang en -> room.lang en", en)
    st, i = api("GET", "/api/rooms/" + en["code"])
    check(i["room"].get("lang") == "en", "GET /api/rooms/CODE -> room.lang en", i)
    st, ru = api("POST", "/api/rooms", {"game": "lang-api", "title": "Квиз"})
    check(ru["room"].get("lang") == "ru", "no lang (a 1.2 client) -> ru, as before", ru["room"])
    st, x = api("POST", "/api/rooms", {"game": "lang-api", "lang": "DE"})
    check(x["room"].get("lang") == "ru" and x["room"]["title"] == "Игра", "unknown lang -> ru; default title «Игра»", x["room"])
    st, y = api("POST", "/api/rooms", {"game": "lang-api", "lang": " EN "})
    check(y["room"].get("lang") == "en" and y["room"]["title"] == "Game", "' EN ' -> en; default title “Game”", y["room"])
    st, h = api("GET", "/api/rooms/%s/host?token=%s&lang=ru" % (y["code"], y["token"]))
    check(h["room"]["lang"] == "ru" and api("GET", "/api/rooms/" + y["code"])[1]["room"]["lang"] == "ru",
          "the host reconnecting with &lang=ru switches the room", h["room"])
    st, h = api("GET", "/api/rooms/%s/host?token=%s&lang=xx" % (y["code"], y["token"]))
    check(h["room"]["lang"] == "ru", "a bad &lang= is ignored")
    st, _ = api("GET", "/api/rooms/%s/host?token=wrong&lang=en" % y["code"])
    check(st == 403 and api("GET", "/api/rooms/" + y["code"])[1]["room"]["lang"] == "ru", "…and needs the host token")
    # persisted in the state file
    time.sleep(1.6)
    PHASE[0] = "kill"
    server.send_signal(signal.SIGKILL); server.wait()
    server = SERVER[0] = start_server()
    PHASE[0] = "lang"
    st, i = api("GET", "/api/rooms/" + en["code"])
    check(st == 200 and i["room"].get("lang") == "en", "room.lang survives a hard hub restart (state file)", (st, i))
    st, i = api("GET", "/api/rooms/" + y["code"])
    check(st == 200 and i["room"].get("lang") == "ru", "…and so does a switched language", (st, i))
    for r in (en, ru, x, y):
        api("POST", "/api/rooms/%s/close" % r["code"], {"token": r["token"]})

    # --- an English TV (Party.configure({lang:'en'}) in the harness)
    tvctx = browser.new_context(viewport={"width": 1920, "height": 1080})
    tv = tvctx.new_page(); watch(tv, "tv-lang")
    harness = "file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB + "&game=lang"
    tv.goto(harness + "&lang=en")
    info = wait(lambda: tv.evaluate("H.ready.length && H.ready[0]"))
    code = info and info["code"]
    check(info and info["joinUrl"] == "%s/?r=%s&l=en" % (HUB, code), "joinUrl carries &l=en", info)
    check(info and info.get("lang") == "en" and tv.evaluate("H.room.lang") == "en", "onReady info.lang / room.lang = en")
    check(api("GET", "/api/rooms/" + code)[1]["room"].get("lang") == "en", "the hub has the room as en")
    tv.locator("#qr").screenshot(path=os.path.join(TMP, "qr-en.png"))
    dec = subprocess.run(["node", os.path.join(HERE, "decode-qr.js"), os.path.join(TMP, "qr-en.png")], capture_output=True, text=True)
    check(dec.stdout.strip() == info["joinUrl"], "the QR decodes to the link with &l=en", dec.stdout + dec.stderr)

    # a phone set to Russian opens the English link: the link wins
    pctx = browser.new_context(locale="ru-RU", **iphone)
    ph = pctx.new_page(); watch(ph, "phone:Alex")
    ph.goto(info["joinUrl"])
    check(wait(lambda: ph.inner_text("#chint").startswith("Game: ")), "join screen in English: «Game: Проверка»", ph.inner_text("#chint"))
    check(ph.evaluate("document.documentElement.lang") == "en", "<html lang=en> on the phone")
    static = ph.evaluate("""() => ({brand: document.querySelector('.brand b').textContent, sub: document.getElementById('jsub').textContent,
        code: document.querySelector('label[for=code]').textContent, name: document.querySelector('label[for=name]').textContent,
        ph: document.getElementById('name').placeholder, go: document.getElementById('go').textContent,
        foot: document.querySelector('.foot').textContent, title: document.title})""")
    check(static == {"brand": "Player remote", "sub": "Your phone is the controller", "code": "Code from the TV screen",
                     "name": "Your name", "ph": "e.g. Alex", "go": "Join the game",
                     "foot": "Your phone and the TV must be on the same Wi-Fi", "title": "Player remote"},
          "every text of the join screen is English", static)
    ph.tap("#go")
    check(wait(lambda: ph.inner_text("#nhint") == "What\u2019s your name?"), "validation hint in English", ph.inner_text("#nhint"))
    shot(ph, "50-en-join")
    ph.fill("#name", "Alex"); ph.tap("#go")
    check(wait(lambda: ph.locator(".lobby").count() == 1), "joined")
    lob = ph.inner_text("#view")
    check("Alex, you\u2019re in!" in lob and "Watch the TV" in lob, "default lobby text in English", lob)
    check("l=en" in ph.url, "the page address keeps l=en (survives a reload)", ph.url)
    shot(ph, "51-en-lobby")
    pid = tv.evaluate("H.room.players()[0].id")

    def send(view):
        tv.evaluate("(v) => H.room.send('all', v)", view)

    # game texts stay as sent, the page fills only what is empty
    send({"type": "choice", "id": "e1", "text": "Capital of Peru?", "options": ["Lima", "Quito", "Bogotá", "La Paz"], "colors": "auto", "header": "Quiz · round 1"})
    wait(lambda: ph.locator(".opts .btn").count() == 4)
    ph.locator(".opts .btn").nth(0).tap()
    check(wait(lambda: "Answer received" in ph.inner_text(".status")), "«Answer received»", ph.inner_text("#view"))
    tv.evaluate("H.room.update('all', {reveal: {correct: 0}})")
    check(wait(lambda: "Correct!" in ph.inner_text(".result")), "reveal: «Correct!»")
    shot(ph, "52-en-choice-reveal")
    send({"type": "number", "id": "e2", "text": "How many legs does a spider have?", "min": 1, "max": 20})
    check(wait(lambda: ph.inner_text(".numhint") == "from 1 to 20"), "number view: «from 1 to 20»", ph.inner_text("#view"))
    check(ph.locator(".pad .go").inner_text() == "OK", "keypad OK key")
    ph.locator(".pad .btn", has_text="8").tap()
    shot(ph, "53-en-number")
    ph.locator(".pad .go").tap()
    tv.evaluate("H.room.update('all', {reveal: {correct: 8}})")
    check(wait(lambda: "Correct answer: 8" in ph.inner_text(".numhint") and "Correct!" in ph.inner_text(".result")), "«Correct answer: 8»")
    send({"type": "text", "id": "e3", "text": "Name a city"})
    check(wait(lambda: ph.locator(".textbox input").get_attribute("placeholder") == "Your answer"
               and ph.inner_text("#view form .btn") == "Send"), "text view: «Your answer» / «Send»")
    send({"type": "card", "id": "e4", "word": "Elephant", "hint": "Your word"})
    check(wait(lambda: "Don\u2019t show your screen!" in ph.text_content(".secret")), "card: «Don’t show your screen!»")
    shot(ph, "54-en-card")
    send({"type": "buzzer", "id": "e5", "text": "Buzz if you know"})
    check(wait(lambda: ph.text_content(".buzz") == "Press!"), "buzzer: «Press!»")
    ph.locator(".buzz").tap()
    check(wait(lambda: ph.text_content(".buzz") == "Pressed!"), "…«Pressed!»")
    send({"type": "order", "id": "e6", "text": "Oldest first", "items": ["Rome", "Paris", "Berlin"]})
    check(wait(lambda: ph.locator(".rows .mv.up").first.get_attribute("aria-label") == "Move up"
               and ph.inner_text("#view > .btn") == "Done"), "order: «Move up» / «Done»")
    send({"type": "choice", "id": "e7", "text": "Quick!", "options": ["Yes", "No"], "timer": {"seconds": 1}})
    check(wait(lambda: "Time\u2019s up" in ph.inner_text("#view"), 5), "«Time’s up» when the timer ends")
    shot(ph, "55-en-time-up")
    send({"type": "draw", "id": "e8", "word": "Cat"})
    check(wait(lambda: ph.locator(".dhead .kick").count() == 1 and "Draw" in ph.text_content(".dhead .kick")
               and ph.text_content(".dgo") == "Done"), "draw: «Draw» / «Done»", ph.text_content("#view"))
    check(ph.locator(".dtools .er").get_attribute("aria-label") == "Eraser", "draw tool labels in English")
    ph.locator(".dgo").tap()
    check(wait(lambda: ph.inner_text("#toast") == "Draw something first"), "toast «Draw something first»")
    shot(ph, "56-en-draw")
    send({"type": "lobby", "id": "e9"})
    wait(lambda: ph.locator(".lobby").count() == 1)
    ph.tap("#menu")
    sheet = ph.inner_text("#sheet")
    check("Leave the game?" in sheet and "Stay" in sheet and "Leave" in sheet, "leave sheet in English", sheet)
    shot(ph, "57-en-leave-sheet")
    ph.tap("#stay")
    tv.close()
    check(wait(lambda: "The TV is offline" in ph.inner_text("#banner"), 8), "banner «The TV is offline — waiting…»")
    shot(ph, "58-en-tv-offline")

    # the TV switches to Russian (a reload = resume of the same room): the phone follows
    tv = tvctx.new_page(); watch(tv, "tv-lang-ru")
    tv.goto(harness + "&lang=ru")
    info2 = wait(lambda: tv.evaluate("H.ready.length && H.ready[0]"))
    check(info2 and info2["code"] == code and info2["resumed"], "same room resumed after the reload", info2)
    check(info2 and info2["joinUrl"] == "%s/?r=%s&l=ru" % (HUB, code) and tv.evaluate("H.room.lang") == "ru", "joinUrl now &l=ru, room.lang ru", info2)
    check(api("GET", "/api/rooms/" + code)[1]["room"].get("lang") == "ru", "the hub switched the room to ru")
    check(wait(lambda: "Alex, ты в игре!" in ph.inner_text("#view"), 8), "the phone switched to Russian by itself", ph.inner_text("#view"))
    check(ph.evaluate("document.documentElement.lang") == "ru" and ph.locator("#banner.show").count() == 0, "html lang ru, banner gone")
    ph.tap("#menu")
    check("Выйти из игры?" in ph.inner_text("#sheet"), "leave sheet now in Russian")
    shot(ph, "59-ru-after-switch")
    ph.tap("#stay")

    # an English phone without ?l= (typed the address): its own language first, then the room's
    ectx = browser.new_context(locale="en-US", **iphone)
    ph2 = ectx.new_page(); watch(ph2, "phone:Боб")
    ph2.goto(HUB + "/")
    check(ph2.inner_text("#go") == "Join the game" and ph2.evaluate("document.documentElement.lang") == "en",
          "no ?l=: an English phone starts in English")
    shot(ph2, "60-en-join-navigator")
    ph2.locator("#code").press_sequentially(code.lower())
    check(wait(lambda: ph2.inner_text("#chint").startswith("Игра: ")), "a Russian room code switches the page to Russian", ph2.inner_text("#chint"))
    check(ph2.inner_text("#go") == "Войти в игру" and ph2.inner_text(".brand b") == "Пульт игрока", "…all of it")
    ph2.fill("#name", "Боб")
    shot(ph2, "61-ru-join")
    ph2.tap("#go")
    check(wait(lambda: "Боб, ты в игре!" in ph2.inner_text("#view")), "Russian lobby")
    shot(ph2, "62-ru-lobby")
    ectx.close()
    rctx = browser.new_context(locale="ru-RU", **iphone)
    ph3 = rctx.new_page()
    ph3.goto(HUB + "/")
    check(ph3.inner_text("#go") == "Войти в игру", "no ?l=: a Russian phone starts in Russian")
    rctx.close()
    tv.evaluate("H.room.close()")
    tv.close(); tvctx.close(); pctx.close()

    # --- tvkit 1.3 drives party.js: TV.lang -> the room's language
    page = "file://" + os.path.join(HERE, "tvkit-host.html") + "?hub=" + HUB
    for q, want, label in [("", "en", "fresh TV (no tv.lang) -> en"), ("&lang=ru", "ru", "TV.lang ru (?lang=ru) -> ru"),
                           ("&cfg=ru", "ru", "Party.configure({lang:'ru'}) beats TV.lang en")]:
        c = browser.new_context(viewport={"width": 1920, "height": 1080})
        p = c.new_page(); watch(p, "tvkit-host")
        p.goto(page + q + "&game=k" + want)
        r = wait(lambda: p.evaluate("H.ready.length && H.ready[0]"))
        check(r and r["lang"] == want and r["joinUrl"].endswith("&l=" + want) and p.evaluate("Party.lang()") == want
              and api("GET", "/api/rooms/" + r["code"])[1]["room"].get("lang") == want, label, r)
        if r:
            p.evaluate("H.room.close()")
        c.close()
    c = browser.new_context()
    p = c.new_page()
    p.goto("file://" + os.path.join(HERE, "tvkit-host.html") + "?hub=http://127.0.0.1:9&game=down")
    err = wait(lambda: p.evaluate("H.errors.length && H.errors[0]"), 8)
    check(err and err["code"] == "unreachable" and err["message"].startswith("Hub unreachable: "), "party.js error text in English", err)
    check(p.evaluate("Party.version") >= "1.5.0", "party.js reports 1.5.0 or newer")
    c.close()
    return server


def main():
    os.makedirs(SHOTS, exist_ok=True)
    server = start_server()
    SERVER[0] = server
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        iphone = pw.devices["iPhone 13"]
        tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080})
        names = ["Аня", "Борис", "Виктория"]
        ctxs = [browser.new_context(**iphone) for _ in names]
        phones = [c.new_page() for c in ctxs]
        for p, n in zip(phones, names):
            watch(p, "phone:" + n)

        # ------------------------------------------------------------------
        print("\n[1] example-host.html from file:// (cross-origin), join, quiz round")
        PHASE[0] = "example"
        tv = tv_ctx.new_page(); watch(tv, "tv-example")
        tv.goto("file://" + os.path.join(ROOT, "example-host.html") + "?hub=" + HUB)
        code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text("#code").strip()))
        check(code, "host created a room over CORS from file:// (code %s)" % code)
        check(all(ch in "ACEHKMPTX2345679" for ch in code or "?"), "code uses the unambiguous alphabet")
        tv.locator("#qr").screenshot(path=os.path.join(TMP, "qr.png"))
        dec = subprocess.run(["node", os.path.join(HERE, "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
        check(dec.stdout.strip() == "%s/?r=%s&l=ru" % (HUB, code), "QR on the TV decodes (jsQR) to the join URL (+ &l=ru: no tvkit -> Russian room)", dec.stdout + dec.stderr)

        # phone 1 and 2 via the QR URL, phone 3 types the code on a Russian keyboard
        phones[0].goto("%s/?r=%s" % (HUB, code))
        check(wait(lambda: phones[0].input_value("#code") == code), "code is prefilled from ?r=")
        check(wait(lambda: "Квиз" in phones[0].inner_text("#chint")), "join screen shows the game title for a valid code")
        shot(phones[0], "01-join-empty")
        phones[0].fill("#name", names[0])
        shot(phones[0], "02-join-filled")
        phones[0].tap("#go")
        phones[1].goto("%s/?r=%s" % (HUB, code)); phones[1].fill("#name", names[1]); phones[1].tap("#go")
        cyr = "".join({"A": "а", "C": "с", "E": "е", "H": "н", "K": "к", "M": "м", "P": "р", "T": "т", "X": "х"}.get(c, c) for c in code)
        phones[2].goto(HUB + "/")
        phones[2].locator("#code").press_sequentially(cyr)
        check(phones[2].input_value("#code") == code, "Cyrillic look-alike letters fold to the Latin code (%s -> %s)" % (cyr, code))
        phones[2].fill("#name", names[2]); phones[2].tap("#go")
        check(wait(lambda: tv.locator(".pl").count() == 3), "host shows 3 players")
        check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones)), "all phones show the lobby view")
        shot(phones[0], "03-lobby")
        shot(tv, "10-tv-lobby")
        # bad code
        st, _ = api("GET", "/api/rooms/ZZZZ")
        check(st == 404, "unknown room code -> 404")

        tv.click("#start")
        check(wait(lambda: all(p.locator(".opts .btn").count() == 4 for p in phones)), "choice view with 4 options reached every phone")
        check(wait(lambda: not phones[0].locator("#timer").is_hidden()), "countdown bar is visible")
        shot(phones[0], "04-choice")
        shot(tv, "11-tv-question")
        right = tv.evaluate("(function(){var o=document.querySelectorAll('.opt');return Array.prototype.map.call(o,function(x){return x.textContent})})()")
        # Борис answers first with option 0, then Аня option 1, then Виктория option 0
        phones[1].locator(".opts .btn").nth(0).tap(); phones[1].wait_for_timeout(120)
        phones[0].locator(".opts .btn").nth(1).tap()
        check(wait(lambda: "Ответ принят" in phones[0].inner_text(".status")), "phone locks and shows «Ответ принят»")
        check(phones[0].locator(".opts .btn:disabled").count() == 4, "all options disabled after answering (no double submit)")
        shot(phones[0], "05-choice-answered")
        phones[2].locator(".opts .btn").nth(0).tap()
        check(wait(lambda: all(p.locator(".result").count() == 1 for p in phones)), "host revealed: every phone shows a result banner")
        texts = [p.inner_text(".result") for p in phones]
        check(any("Верно" in t for t in texts) or all("Неверно" in t for t in texts), "reveal shows Верно/Неверно", texts)
        shot(phones[0], "06-choice-reveal-a"); shot(phones[1], "06-choice-reveal-b")
        shot(tv, "12-tv-reveal")
        check(tv.locator("#start").is_visible(), "host shows «Дальше» and kept score")
        scores = tv.evaluate("JSON.parse(localStorage.getItem('example-quiz')).scores")
        print("     scores:", scores, "| reveal texts:", [t.replace("\n", " / ") for t in texts])
        # play to the end for the final screens
        for _ in range(4):
            tv.click("#start")
            wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones))
            for i, p in enumerate(phones):
                p.locator(".opts .btn").nth(i).tap()
            wait(lambda: tv.locator("#start").is_visible() and tv.inner_text("#start") in ("Дальше", "Итоги"))
        scores = tv.evaluate("JSON.parse(localStorage.getItem('example-quiz')).scores")
        check(len(scores) >= 1 and all(v % 50 == 0 for v in scores.values()), "host kept score across 5 rounds", scores)
        print("     final scores:", scores)
        tv.click("#start")
        check(wait(lambda: all(p.locator(".msg").count() == 1 for p in phones)), "final message views delivered")
        shot(tv, "13-tv-final"); shot(phones[0], "07-final-a"); shot(phones[1], "07-final-b")
        tv.evaluate("__room.close()")
        check(wait(lambda: all(not p.locator("#join").is_hidden() for p in phones)), "room.close(): phones return to the join screen")
        check("заверш" in phones[0].inner_text("#notice"), "phone says the game has ended", phones[0].inner_text("#notice"))
        shot(phones[0], "08-closed")
        tv.close()

        # ------------------------------------------------------------------
        print("\n[2] every view type through the harness host")
        PHASE[0] = "views"
        tv = tv_ctx.new_page(); watch(tv, "tv-harness")
        tv.goto("file://" + os.path.join(HERE, "host-harness.html") + "?hub=" + HUB)
        code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
        for p, n in zip(phones, names):
            p.goto("%s/?r=%s" % (HUB, code))
            wait(lambda: p.input_value("#name") != "")
            check(p.input_value("#name") == n, "name remembered on the phone (%s)" % n)
            p.tap("#go")
        check(wait(lambda: tv.evaluate("H.joins.length") == 3), "onJoin fired 3 times", tv.evaluate("H.joins"))
        ids = [tv.evaluate("byName(%s)" % json.dumps(n)) for n in names]
        ev = lambda: tv.evaluate("H.events")
        clear = lambda: tv.evaluate("H.events.length = 0")

        def send(target, view, patch=False):
            tv.evaluate("(a) => H.room[a[2] ? 'update' : 'send'](a[0], a[1])", [target, view, patch])

        # per-player different views at the same time
        send(ids[0], {"type": "choice", "id": "mix", "text": "Что больше?", "header": "Больше-меньше · раунд 2", "score": "300 очк.",
                      "options": [{"id": "hi", "text": "Больше", "color": "green"}, {"id": "lo", "text": "Меньше", "color": "red"}]})
        send(ids[1], {"type": "buzzer", "id": "mix", "title": "Своя игра", "text": "Жми, если знаешь ответ", "header": "Раунд 1", "score": 1200})
        send(ids[2], {"type": "text", "id": "mix", "title": "Вопрос 3", "text": "Назови любой город на букву «К»", "max": 30, "header": "Города"})
        check(wait(lambda: phones[0].locator(".opts .btn").count() == 2 and phones[1].locator(".buzz").count() == 1
                   and phones[2].locator(".textbox input").count() == 1), "three players see three different views at once")
        shot(phones[0], "20-choice-2"); shot(phones[1], "21-buzzer"); shot(phones[2], "22-text")
        check(phones[0].inner_text("#score") == "300 очк." and "раунд 2" in phones[0].inner_text("#header"), "header and score line shown")
        phones[1].locator(".buzz").tap()
        phones[2].locator(".textbox input").fill("Калуга")
        shot(phones[2], "22-text-typed")
        phones[2].locator("#view form .btn").tap()
        phones[0].locator(".opts .btn").nth(0).tap()
        got = wait(lambda: len(ev()) == 3 and ev())
        check(got, "host received one event from each player")
        by = {e["name"]: e for e in (got or [])}
        check(by.get("Борис", {}).get("type") == "press", "buzzer -> type 'press'")
        check(by.get("Виктория", {}).get("type") == "submit" and by["Виктория"]["value"] == "Калуга", "text -> type 'submit' with the typed value")
        check(by.get("Аня", {}).get("type") == "answer" and by["Аня"]["value"] == "hi", "choice -> type 'answer' with the option id")
        check(all(isinstance(e["at"], int) and e["at"] > 1.6e12 and e["ms"] >= 0 for e in got or []), "events carry server time `at` and `ms`")
        shot(phones[1], "21-buzzer-pressed"); shot(phones[2], "22-text-sent")

        # answer order by server timestamp
        clear()
        send("all", {"type": "choice", "id": "race", "text": "Кто быстрее?", "colors": "auto", "options": ["Раз", "Два", "Три", "Четыре"]})
        wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones))
        shot(phones[0], "23-choice-auto-colors")
        for i in (2, 0, 1):
            phones[i].locator(".opts .btn").nth(i).tap(); phones[i].wait_for_timeout(150)
        got = wait(lambda: len(ev()) == 3 and ev())
        order = [e["name"] for e in sorted(got or [], key=lambda e: e["at"])]
        check(order == ["Виктория", "Аня", "Борис"], "ranking by `at` matches the real tap order", order)
        check(got and got[0]["at"] <= got[1]["at"] <= got[2]["at"], "`at` is monotonic in arrival order")
        # double submit is impossible, even bypassing the UI
        creds = phones[0].evaluate("JSON.parse(localStorage.getItem('party:room:%s'))" % code)
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "race", "type": "answer", "value": 3})
        check(st == 200 and j.get("duplicate") and len(ev()) == 3, "second answer to the same view is ignored by the hub")
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "old", "type": "answer", "value": 1})
        check(st == 409 and j["error"] == "stale", "answer to an old view -> 409 stale")
        send("all", {"reveal": {"correct": 0}}, patch=True)
        check(wait(lambda: "Верно" in phones[0].inner_text(".result") and "Неверно" in phones[1].inner_text(".result")), "reveal by patch: right for one, wrong for another")
        shot(phones[1], "23-choice-wrong")

        # 8 options
        send(ids[0], {"type": "choice", "text": "Выбери тему", "colors": "auto", "options": ["Кино", "Музыка", "Спорт", "История", "Наука", "Еда", "Города", "Разное"]})
        wait(lambda: phones[0].locator(".opts .btn").count() == 8); shot(phones[0], "24-choice-8")
        send(ids[0], {"type": "choice", "text": "Какой фильм снял Леонид Гайдай?", "options": ["Иван Васильевич меняет профессию", "Служебный роман", "Москва слезам не верит", "Белое солнце пустыни", "Ирония судьбы, или С лёгким паром!"]})
        wait(lambda: phones[0].locator(".opts .btn").count() == 5); shot(phones[0], "24-choice-5-long")

        # buzzer locked -> unlocked
        clear()
        send("all", {"type": "buzzer", "id": "bz", "locked": True, "text": "Слушай вопрос"})
        wait(lambda: phones[0].locator(".buzz.is-locked").count() == 1)
        shot(phones[0], "25-buzzer-locked")
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "bz", "type": "press"})
        check(st == 409 and j["error"] == "locked", "pressing a locked buzzer is rejected by the hub")
        send("all", {"locked": None}, patch=True)
        wait(lambda: phones[0].locator(".buzz:not(:disabled)").count() == 1)
        phones[1].locator(".buzz").tap(); phones[0].locator(".buzz").tap()
        got = wait(lambda: len(ev()) == 2 and ev())
        check(got and got[0]["name"] == "Борис" and got[0]["at"] <= got[1]["at"], "buzzer: first press arrives first with the earlier timestamp")

        # card (word games) incl. repeat
        clear()
        send(ids[0], {"type": "card", "id": "w1", "header": "Шляпа · команда «Коты»", "score": "4 слова", "hint": "Объясни слово", "word": "Электричка",
                      "actions": [{"id": "ok", "text": "Угадано", "color": "green"}, {"id": "skip", "text": "Пропуск", "color": "gray"}], "timer": {"seconds": 40}})
        wait(lambda: phones[0].locator(".cardbox .word").count() == 1)
        check("не показывай экран" in phones[0].inner_text(".secret").lower(), "card warns «Не показывай экран!»", phones[0].inner_text(".secret"))
        fs = phones[0].evaluate("parseFloat(getComputedStyle(document.querySelector('.cardbox .word')).fontSize)")
        fits = phones[0].evaluate("(function(){var w=document.querySelector('.cardbox .word'),b=document.querySelector('.wordfit');return w.scrollWidth<=b.clientWidth+1})()")
        check(fs >= 40 and fits, "card word is large and fits (font %.0fpx)" % fs)
        shot(phones[0], "26-card")
        check(phones[1].locator(".cardbox").count() == 0, "the card is shown only to the addressed player")
        phones[0].locator(".actions .btn").nth(0).tap()
        got = wait(lambda: len(ev()) == 1 and ev())
        check(got and got[0]["type"] == "action" and got[0]["value"] == "ok", "card action -> type 'action'")
        send(ids[0], {"type": "card", "id": "w2", "hint": "Покажи без слов", "word": "Чистить зубы на бегу", "sub": "Крокодил", "actions": ["Угадали", "Пропуск", "Нарушение"]})
        wait(lambda: phones[0].locator(".actions .btn").count() == 3); shot(phones[0], "26-card-phrase")
        send(ids[0], {"type": "card", "id": "w3", "word": "Достопримечательность", "actions": [{"id": "+1", "text": "+1"}], "repeat": True})
        wait(lambda: "Достоприм" in phones[0].inner_text(".cardbox .word")); shot(phones[0], "26-card-longword")
        fits = phones[0].evaluate("(function(){var w=document.querySelector('.cardbox .word'),b=document.querySelector('.wordfit');return w.scrollWidth<=b.clientWidth+1})()")
        check(fits, "a 21-letter word still fits the card")
        clear()
        for _ in range(3):
            wait(lambda: phones[0].locator(".actions .btn:not(:disabled)").count() == 1)
            phones[0].locator(".actions .btn").tap()
        check(wait(lambda: len(ev()) == 3), "repeat:true lets one view send several actions", len(ev()))

        # order
        clear()
        send(ids[1], {"type": "order", "id": "ord", "header": "Хронология", "text": "Расставь от раннего к позднему",
                      "items": [{"id": "c", "text": "Полёт Гагарина"}, {"id": "a", "text": "Крещение Руси"}, {"id": "d", "text": "Первый iPhone"}, {"id": "b", "text": "Отмена крепостного права"}]})
        wait(lambda: phones[1].locator(".row").count() == 4); shot(phones[1], "27-order")
        phones[1].locator(".row").nth(1).locator(".mv.up").tap()        # a c d b
        phones[1].locator(".row").nth(3).locator(".mv.up").tap()        # a c b d
        phones[1].locator(".row").nth(2).locator(".mv.up").tap()        # a b c d
        shot(phones[1], "27-order-moved")
        phones[1].locator("#view > .btn.primary").tap()
        got = wait(lambda: len(ev()) == 1 and ev())
        check(got and got[0]["type"] == "submit" and got[0]["value"] == ["a", "b", "c", "d"], "order -> submit with ids in the chosen order", got)
        send(ids[1], {"reveal": {"correct": ["a", "b", "d", "c"], "text": "2 из 4 на месте"}}, patch=True)
        wait(lambda: phones[1].locator(".row.ok").count() == 2); shot(phones[1], "27-order-reveal")
        check(phones[1].locator(".row.no").count() == 2, "order reveal marks right and wrong rows")

        # number
        clear()
        send(ids[2], {"type": "number", "id": "num", "header": "Больше-меньше", "text": "В каком году вышел фильм «Бриллиантовая рука»?", "min": 1900, "max": 2025})
        wait(lambda: phones[2].locator(".pad .btn").count() == 12); shot(phones[2], "28-number")
        key = lambda k: phones[2].locator(".pad .btn", has_text=k).first.tap()
        for k in "19": key(k)
        phones[2].locator(".pad .btn.go").tap(); phones[2].wait_for_timeout(400)
        check(len(ev()) == 0, "number below `min` is not sent")
        for k in "68": key(k)
        shot(phones[2], "28-number-typed")
        phones[2].locator(".pad .btn.go").tap()
        got = wait(lambda: len(ev()) == 1 and ev())
        check(got and got[0]["value"] == 1968 and got[0]["type"] == "submit", "number -> submit with a numeric value", got)
        send(ids[2], {"reveal": {"correct": 1968, "text": "+200"}}, patch=True)
        wait(lambda: phones[2].locator(".result.good").count() == 1); shot(phones[2], "28-number-reveal")

        # message states + lobby
        send(ids[0], {"type": "message", "state": "good", "title": "Верно!", "text": "+150 очков\nТы на 1-м месте", "header": "Квиз · вопрос 4", "score": "450 очк."})
        send(ids[1], {"type": "message", "state": "bad", "title": "Мимо", "text": "Правильный ответ: Канберра"})
        send(ids[2], {"type": "message", "title": "Смотри на экран", "text": "Сейчас будет следующий раунд", "icon": "📺"})
        check(wait(lambda: phones[0].locator(".msg.good").count() == 1 and phones[1].locator(".msg.bad").count() == 1 and phones[2].locator(".msg.neutral").count() == 1), "message view: good / bad / neutral")
        shot(phones[0], "29-message-good"); shot(phones[1], "29-message-bad"); shot(phones[2], "29-message-neutral")
        send(ids[2], {"type": "hologram", "title": "Будущий тип экрана", "text": "Старый телефон покажет текст"})
        check(wait(lambda: "Будущий" in phones[2].inner_text("#view")), "unknown view type degrades to title + text")

        # timer expiry
        clear()
        send(ids[0], {"type": "choice", "id": "tm", "text": "Успей за 2 секунды", "options": ["Да", "Нет"], "timer": {"seconds": 2}})
        wait(lambda: phones[0].locator(".opts .btn").count() == 2)
        check(wait(lambda: "Время вышло" in phones[0].inner_text("#view"), 4), "phone locks with «Время вышло» when the timer ends")
        shot(phones[0], "30-timer-expired")
        time.sleep(1.2)
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "tm", "type": "answer", "value": 0})
        check(st == 409 and j["error"] == "late" and len(ev()) == 0, "hub rejects an answer after the timer (+1 s grace)")

        # ------------------------------------------------------------------
        print("\n[3] authorisation and limits")
        st, j = api("POST", "/api/rooms/%s/send" % code, {"token": "nope", "to": "all", "view": {"type": "message", "title": "x"}})
        check(st == 403, "send without the host token -> 403")
        st, j = api("POST", "/api/rooms/%s/send" % code, {"to": "all", "view": {"type": "message", "title": "x"}})
        check(st == 403, "send with no token -> 403")
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": ids[1], "key": creds["key"], "view_id": "x", "type": "answer", "value": 1})
        check(st == 403, "event for another player's id with my key -> 403")
        st, j = api("POST", "/api/rooms/%s/kick" % code, {"token": creds["key"], "player": ids[1]})
        check(st == 403, "kick with a player key -> 403")
        st, j = api("GET", "/api/rooms/%s/host?token=bad" % code)
        check(st == 403, "host check with a bad token -> 403")
        tok = tv.evaluate("JSON.parse(localStorage.getItem('party:host:harness')).token")
        st, j = api("POST", "/api/rooms/%s/send" % code, {"token": tok, "to": "all", "view": {"type": "message", "text": "я" * 20000}})
        check(st == 413, "oversized view -> 413")
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "tm", "type": "submit", "value": "x" * 5000})
        check(st == 413, "oversized event value -> 413")
        try:
            req = urllib.request.Request(HUB + "/api/rooms", data=b"x" * 100000, method="POST")
            urllib.request.urlopen(req, timeout=5); st = 200
        except urllib.error.HTTPError as e:
            st = e.code
        except Exception:
            st = -1
        check(st == 413, "oversized POST body -> 413", st)
        req = urllib.request.Request(HUB + "/api/rooms", method="OPTIONS", headers={"Origin": "null", "Access-Control-Request-Method": "POST"})
        with urllib.request.urlopen(req, timeout=5) as r:
            check(r.status == 204 and r.headers.get("Access-Control-Allow-Origin") == "*", "OPTIONS preflight answered with CORS headers")
        st, j = api("POST", "/api/rooms/%s/join" % code, {"name": "Аня"})
        check(st == 200 and j["name"] == "Аня 2", "duplicate name gets a suffix", j.get("name"))

        # ------------------------------------------------------------------
        print("\n[4] phone reload mid-game")
        PHASE[0] = "reload"
        clear(); tv.evaluate("H.leaves.length = 0; H.rejoins.length = 0")
        send("all", {"type": "choice", "id": "keep", "text": "Вопрос переживёт перезагрузку?", "score": "777", "options": [{"id": "y", "text": "Да", "color": "green"}, {"id": "n", "text": "Нет", "color": "red"}]})
        wait(lambda: phones[0].locator(".opts .btn").count() == 2)
        phones[0].locator(".opts .btn").nth(0).tap()
        wait(lambda: len(ev()) == 1)
        phones[0].reload()
        check(wait(lambda: phones[0].locator(".opts .btn").count() == 2 and phones[0].inner_text("#pname") == "Аня"), "after reload the phone is the same player on the same view, no form shown")
        check(wait(lambda: "Ответ принят" in phones[0].inner_text("#view")) and phones[0].locator(".opts .btn:disabled").count() == 2, "the answer given before the reload is still locked in")
        check(phones[0].inner_text("#score") == "777", "score line restored")
        c2 = phones[0].evaluate("JSON.parse(localStorage.getItem('party:room:%s'))" % code)
        check(c2["id"] == creds["id"], "same player id after reload")
        time.sleep(1.5)
        lr = tv.evaluate("[H.leaves, H.rejoins]")
        check(lr in ([[], []], [["Аня"], ["Аня"]]), "host saw either nothing (reload faster than the hub's 1 s disconnect check) or leave+rejoin: %s" % lr)
        check(tv.evaluate("H.room.players().length") == 3 and tv.evaluate("H.room.player(%s).online" % json.dumps(ids[0])), "player count unchanged and the player is online", tv.evaluate("H.room.players().length"))
        phones[0].goto("about:blank")          # a slow reload: away for 2.5 s
        check(wait(lambda: tv.evaluate("H.leaves.indexOf('Аня') >= 0"), 5), "page closed: host gets onLeave within ~1 s")
        time.sleep(1.0)
        phones[0].goto("%s/?r=%s" % (HUB, code))
        check(wait(lambda: tv.evaluate("H.rejoins.indexOf('Аня') >= 0")) and wait(lambda: phones[0].locator(".opts .btn:disabled").count() == 2), "page reopened: host gets onRejoin, same player, answer still locked")
        phones[1].reload()   # reload BEFORE answering: must still be able to answer
        wait(lambda: phones[1].locator(".opts .btn:not(:disabled)").count() == 2)
        phones[1].locator(".opts .btn").nth(1).tap()
        check(wait(lambda: len(ev()) == 2 and ev()[1]["name"] == "Борис" and ev()[1]["value"] == "n"), "a player who reloads before answering can still answer")

        # ------------------------------------------------------------------
        print("\n[5] phone goes offline and comes back")
        PHASE[0] = "offline"
        tv.evaluate("H.leaves.length = 0; H.rejoins.length = 0")
        ctxs[2].set_offline(True)
        check(wait(lambda: "show" in (phones[2].get_attribute("#banner", "class") or ""), 8), "offline phone shows «Нет связи — переподключаемся…»")
        check("переподключаемся" in phones[2].inner_text("#banner"), "banner text is right")
        shot(phones[2], "31-reconnecting")
        left = wait(lambda: tv.evaluate("H.leaves.indexOf('Виктория') >= 0"), 15)
        check(left, "host got onLeave for the offline phone")
        check(tv.evaluate("H.room.player(%s).online" % json.dumps(ids[2])) is False, "player is marked offline in room.players()")
        send(ids[2], {"type": "message", "id": "back", "title": "С возвращением!", "text": "Это пришло, пока тебя не было"})
        ctxs[2].set_offline(False)
        check(wait(lambda: "С возвращением" in phones[2].inner_text("#view"), 10), "back online: the view sent meanwhile is shown")
        check(wait(lambda: "show" not in (phones[2].get_attribute("#banner", "class") or "")), "banner hides after reconnect")
        check(wait(lambda: tv.evaluate("H.rejoins.indexOf('Виктория') >= 0")), "host got onRejoin")
        # screen lock/unlock: the page becomes hidden, stream is killed by the OS, page becomes visible
        phones[2].evaluate("(function(){Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden'}});document.dispatchEvent(new Event('visibilitychange'))})()")
        phones[2].evaluate("(function(){var E=window.EventSource;window.__n=0;window.EventSource=function(u){window.__n++;return new E(u)}})()")
        send(ids[2], {"type": "message", "id": "unlock", "title": "После разблокировки"})
        phones[2].wait_for_timeout(300)
        phones[2].evaluate("(function(){Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'visible'}});document.dispatchEvent(new Event('visibilitychange'))})()")
        check("После разблокировки" in phones[2].inner_text("#view"), "view is current when the page becomes visible again")

        # ------------------------------------------------------------------
        print("\n[6] host page reload: resume the same room")
        PHASE[0] = "host-reload"
        tv.reload()
        info = wait(lambda: tv.evaluate("H.ready.length && H.ready[0]"))
        check(info and info["code"] == code and info["resumed"] is True, "host resumed the same room with the stored code + token", info)
        check(wait(lambda: tv.evaluate("H.lists.length && H.lists[H.lists.length-1].length") == 3), "host received the current player list again", tv.evaluate("H.lists"))
        check(wait(lambda: tv.evaluate("H.joins.length") == 3), "onJoin fired for each existing player after resume")
        clear()
        send("all", {"type": "buzzer", "id": "after-reload"})
        wait(lambda: phones[0].locator(".buzz:not(:disabled)").count() == 1)
        phones[0].locator(".buzz").tap()
        check(wait(lambda: len(ev()) == 1 and ev()[0]["name"] == "Аня"), "game continues after the host reload")
        check(wait(lambda: "show" not in (phones[0].get_attribute("#banner", "class") or "")), "phones show no banner once the TV is back")

        # ------------------------------------------------------------------
        print("\n[7] load sanity: 20 simulated players answer within a second")
        PHASE[0] = "load"
        clear()
        bots, hello = [], []
        def bot_join(i):
            st, j = api("POST", "/api/rooms/%s/join" % code, {"name": "Бот %d" % i})
            r = urllib.request.urlopen("%s/api/rooms/%s/stream?id=%s&key=%s" % (HUB, code, j["id"], j["key"]), timeout=10)
            bots.append((j, r))
        th = [threading.Thread(target=bot_join, args=(i,)) for i in range(20)]
        [t.start() for t in th]; [t.join() for t in th]
        check(wait(lambda: tv.evaluate("H.room.players().length") == 23), "20 extra players joined (23 in the room)", tv.evaluate("H.room.players().length"))
        send("all", {"type": "choice", "id": "load", "text": "Нагрузка", "options": ["А", "Б", "В", "Г"]})
        time.sleep(0.4)
        lat = []
        def bot_answer(j, i):
            t0 = time.time()
            st, r = api("POST", "/api/rooms/%s/event" % code, {"id": j["id"], "key": j["key"], "view_id": "load", "type": "answer", "value": i % 4, "cid": "c%d" % i})
            lat.append((time.time() - t0, st))
        t0 = time.time()
        th = [threading.Thread(target=bot_answer, args=(b[0], i)) for i, b in enumerate(bots)]
        [t.start() for t in th]; [t.join() for t in th]
        spread = time.time() - t0
        got = wait(lambda: len(ev()) == 20 and ev(), 5)
        delivered = time.time() - t0
        check(got and len(got) == 20, "all 20 answers reached the host (%d) in %.2f s; slowest POST %.0f ms" % (len(ev()), delivered, 1000 * max(l[0] for l in lat)))
        check(all(l[1] == 200 for l in lat) and spread < 1.0, "all 20 POSTs returned 200 within one second (%.2f s)" % spread)
        ats = [e["at"] for e in got or []]
        check(ats == sorted(ats) and len(set(e["name"] for e in got or [])) == 20, "no loss, no duplicates, timestamps ordered")
        st, j = api("POST", "/api/rooms/%s/join" % code, {"name": "x"})
        for i in range(10):
            st, j = api("POST", "/api/rooms/%s/join" % code, {"name": "Лишний %d" % i})
        check(st == 409 and j["error"] == "full", "31st player is refused: room is full", (st, j))
        for j, r in bots:
            r.close()
        check(wait(lambda: tv.evaluate("H.room.players().filter(function(p){return p.online}).length") == 3, 6), "hub noticed 20 dropped connections within seconds", tv.evaluate("H.room.players().filter(function(p){return p.online}).length"))
        for j, r in bots:
            tv.evaluate("(id) => H.room.kick(id)", j["id"])
        wait(lambda: tv.evaluate("H.room.players().length") == 3)

        # ------------------------------------------------------------------
        print("\n[8] hub is killed (SIGKILL) and restarted during a game - with the state file")
        PHASE[0] = "kill"
        send("all", {"type": "choice", "id": "survive", "text": "Этот вопрос переживёт перезапуск хаба?", "options": [{"id": "y", "text": "Да", "color": "green"}, {"id": "n", "text": "Нет", "color": "red"}]})
        wait(lambda: phones[0].locator(".opts .btn").count() == 2)
        phones[1].locator(".opts .btn").nth(0).tap()
        wait(lambda: len(ev()) >= 2)
        time.sleep(1.6)                       # the hub writes its state at most once a second
        clear(); tv.evaluate("H.statuses.length = 0; H.errors.length = 0")
        server.send_signal(signal.SIGKILL); server.wait()
        check(wait(lambda: all("show" in (p.get_attribute("#banner", "class") or "") for p in phones), 8), "all phones show the reconnecting banner")
        check(wait(lambda: "reconnecting" in tv.evaluate("H.statuses"), 8), "host onStatus('reconnecting')", tv.evaluate("H.statuses"))
        phones[0].locator(".opts .btn").nth(1).tap()          # answer while the hub is down
        shot(phones[0], "32-hub-down-answered")
        check(wait(lambda: "offline" in tv.evaluate("H.statuses"), 15), "host onStatus('offline') after ~10 s", tv.evaluate("H.statuses"))
        tv.evaluate("(t) => H.room.send(t, {type:'message', id:'queued', title:'Отправлено, пока хаб лежал'})", ids[1:])  # queued by party.js
        server = SERVER[0] = start_server()
        check(wait(lambda: tv.evaluate("H.statuses[H.statuses.length-1]") == "connected", 12), "host reconnected after the restart", tv.evaluate("H.statuses"))
        check(tv.evaluate("H.room.code") == code and "room_lost" not in tv.evaluate("H.errors"), "same room, same code: restored from party-state.json")
        check(wait(lambda: all("show" not in (p.get_attribute("#banner", "class") or "") for p in phones), 12), "phones reconnected, banner gone")
        got = wait(lambda: [e for e in ev() if e["view_id"] == "survive"], 8)
        check(got and got[0]["name"] == "Аня" and got[0]["value"] == "n", "the answer tapped while the hub was down was delivered after the restart", ev())
        check(wait(lambda: all("Отправлено, пока" in p.inner_text("#view") for p in phones[1:]), 8), "the view the host sent while the hub was down was delivered after the restart")
        check(tv.evaluate("H.room.players().length") == 3 and [tv.evaluate("byName(%s)" % json.dumps(n)) for n in names] == ids, "players, names and ids survived", tv.evaluate("H.lists[H.lists.length-1]"))

        print("\n[9] hub restarted WITHOUT state (--no-state): what is lost")
        PHASE[0] = "kill-nostate"
        server.send_signal(signal.SIGKILL); server.wait()
        os.remove(STATE)
        tv.evaluate("H.statuses.length = 0; H.errors.length = 0; H.ready.length = 0")
        server = SERVER[0] = start_server("--no-state")
        check(wait(lambda: "room_lost" in tv.evaluate("H.errors"), 15), "host gets onError('room_lost')", tv.evaluate("H.errors"))
        new = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"), 10)
        check(new and new != code, "host automatically created a new room (%s -> %s)" % (code, new))
        check(wait(lambda: all(not p.locator("#join").is_hidden() for p in phones), 12), "phones fall back to the join screen")
        check("заверш" in phones[0].inner_text("#notice"), "phone explains that the game ended", phones[0].inner_text("#notice"))
        code = new
        for p in phones:
            p.fill("#code", code); p.tap("#go")
        check(wait(lambda: tv.evaluate("H.room.players().length") == 3), "players can re-join the new room by its code")

        # ------------------------------------------------------------------
        print("\n[10] back gesture, leave, kick, two tabs, close")
        PHASE[0] = "misc"
        phones[0].go_back()
        check(wait(lambda: not phones[0].locator("#sheet").is_hidden()) and phones[0].locator("#game").is_visible(), "back gesture opens «Выйти из игры?» instead of leaving")
        shot(phones[0], "33-leave-sheet")
        phones[0].tap("#stay")
        check(phones[0].locator("#sheet").is_hidden() and "r=" + code in phones[0].url, "«Остаться» keeps the player in the game")
        tab2 = ctxs[1].new_page(); watch(tab2, "phone:Борис-tab2")
        tab2.goto("%s/?r=%s" % (HUB, code))
        check(wait(lambda: tab2.locator("#game").is_visible() and "другой вкладке" in phones[1].inner_text("#view")), "second tab takes over, first tab says so")
        shot(phones[1], "34-other-tab")
        tab2.close()
        phones[1].locator("#view .btn").tap()
        check(wait(lambda: phones[1].locator(".lobby").count() == 1) and wait(lambda: tv.evaluate("H.room.player(byName('Борис')).online")), "«Играть здесь» takes the game back")
        phones[1].wait_for_timeout(1300)
        tv.evaluate("H.leaves.length = 0")
        tv.evaluate("H.room.kick(byName('Борис'))")
        check(wait(lambda: not phones[1].locator("#join").is_hidden() and "убрал" in phones[1].inner_text("#notice")), "kick: phone returns to the join screen with an explanation")
        check(wait(lambda: tv.evaluate("H.room.players().length") == 2), "kicked player is gone from room.players()")
        phones[2].tap("#menu"); phones[2].tap("#quit")
        check(wait(lambda: tv.evaluate("H.room.players().length") == 1 and tv.evaluate("H.leaves.indexOf('Виктория') >= 0")), "player pressed «Выйти»: host gets onLeave and the player is removed")
        tv.evaluate("H.room.close()")
        check(wait(lambda: not phones[0].locator("#join").is_hidden()), "close: last phone returns to the join screen")
        st, _ = api("GET", "/api/rooms/" + code)
        check(st == 404, "closed room is gone from the hub")

        server = lang_section(browser, pw, server)
        browser.close()
    server.send_signal(signal.SIGTERM); server.wait()

    print("\n==== console errors ====")
    expected = [e for e in console_errors if e[0] in ("kill", "kill-nostate", "offline") or "404" in e[2] or "ERR_" in e[2]]
    unexpected = [e for e in console_errors if e not in expected]
    print("network-failure messages while the hub/phone was deliberately down, or expected 4xx: %d" % len(expected))
    for e in sorted(set(expected))[:12]:
        print("   (expected)", e)
    for e in unexpected:
        print("   UNEXPECTED", e)
    check(not unexpected, "no unexpected console errors or page errors")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("  FAILED:", l)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    try:
        main()
    finally:
        if SERVER[0] is not None and SERVER[0].poll() is None:
            SERVER[0].kill()
