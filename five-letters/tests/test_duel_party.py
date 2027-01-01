#!/usr/bin/env python3
"""The duel with phones, end to end: a real hub on 127.0.0.1:8926 (en) / 8927 (ru) with a temporary state, the TV
page over HTTP as in the shell, driven ONLY with the keyboard, emulated phones (iPhone 13, touch).
FL_HUB=cs runs the C# hub of the .tpk shell (needs `dotnet build -c Release shell/test` once), FL_HUB=lg the LG
service hub (Node). TEST_LANG=en (default) or ru.

    two phones join by the QR link -> the setup lists them, no remote players are added · Start ·
    the phone whose turn it is gets a text field, the other sees «Turn: …» and the board as coloured squares ·
    a word that is not in the list is refused on the phone, the turn stays · a word from the phone is played on
    the TV · the turn passes · the TV remote types for the player whose turn it is · the right word scores
    (points by try) on the TV and on the phones · the next round starts with the other player · a TV reload
    mid-round resumes the duel and the room · a third phone that joins mid-duel gets a lobby · ending the duel
    -> the final on the TV and the places on the phones

    python3 tests/test_duel_party.py
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.error
import functools
import http.server
import threading

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helpers import ROOT, focus_id, goto_key, type_word  # noqa: E402

FAMILY = ROOT.parent
LANG = os.environ.get("TEST_LANG", "en")
LANG = LANG if LANG in ("en", "ru") else "en"
PORT = int(os.environ.get("FL_PORT") or (8926 if LANG == "en" else 8927))
HUB = "http://127.0.0.1:%d" % PORT
HUBKIND = os.environ.get("FL_HUB", "py")
SHOTS = ROOT / "shots" / LANG
results, errors = [], []
NAMES = ["Аня", "Борис", "Вика"] if LANG == "ru" else ["Anna", "Ben", "Cara"]


def L(ru, en):
    return en if LANG == "en" else ru


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def wait(fn, timeout=8.0, step=0.05):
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


def start_hub(tmp):
    os.makedirs(os.path.join(tmp, "packs"), exist_ok=True)
    if HUBKIND == "cs":
        cmd = ["dotnet", str(FAMILY / "shell" / "test" / "bin" / "Release" / "net8.0" / "HubTest.dll"), str(PORT), str(FAMILY / "party"), os.path.join(tmp, "state.json")]
    elif HUBKIND == "lg":
        cmd = ["node", str(FAMILY / "lg" / "service" / "main.js"), "--port", str(PORT), "--res", str(FAMILY / "party"),
               "--state", os.path.join(tmp, "state.json"), "--data", os.path.join(tmp, "data")]
    else:
        cmd = [sys.executable, str(FAMILY / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
               "--state", os.path.join(tmp, "state.json"), "--packs-dir", os.path.join(tmp, "packs"),
               "--data-dir", os.path.join(tmp, "data"), "--no-build"]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(150):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    p.kill()
    raise RuntimeError("hub did not start")


def serve_static(folder):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=folder))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % srv.server_address[1]


def watch(page, name):
    def on_console(m):
        if m.type == "error" and "Failed to load resource" not in m.text:
            errors.append((name, m.text))
    def on_response(r):
        if r.status == 404 and name.startswith("phone") and "/api/rooms/" in r.url:
            return
        if r.status >= 400 and not r.url.endswith("/favicon.ico"):
            errors.append((name, "HTTP %d %s" % (r.status, r.url)))
    page.on("console", on_console)
    page.on("response", on_response)
    page.on("pageerror", lambda e: errors.append((name, "PAGEERROR " + str(e))))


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

    def ev(self, js):
        return self.page.evaluate(js)

    def kind(self):
        return self.ev("() => { const v = document.querySelector('#view'); if (!v) return ''; if (v.querySelector('form input.input')) return 'text';"
                       " if (v.querySelector('.msg')) return 'msg'; return 'other'; }")

    def title(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .kicker') || document.querySelector('#view .msg .title'); return k ? k.textContent : ''; }")

    def text(self):
        return self.ev("() => { const k = document.querySelector('#view .prompt .q') || document.querySelector('#view .msg .text'); return k ? k.textContent : ''; }")

    def body(self):
        return self.ev("() => (document.querySelector('#view') || document.body).textContent")

    def send(self, word):
        self.page.fill("#view form input.input", word)
        self.page.tap("#view form button")
        self.page.wait_for_timeout(150)


def shot(page, name, pause=350):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.wait_for_timeout(pause)
    page.screenshot(path=str(SHOTS / (name + ".png")))


def tv_state(tv):
    return tv.evaluate("() => FiveLettersDuel.state()")


def norm(tv, w):
    return tv.evaluate("(w) => FiveLetters.norm(w)", w)


def wrong(tv, n, target, avoid=()):
    return tv.evaluate("""([n, t, avoid]) => FiveLetters.answersOf(n).map(FiveLetters.norm).filter(w => w !== t && avoid.indexOf(w) < 0 && w.charAt(0) !== t.charAt(0))[0]""",
                       [n, target, list(avoid)])


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv = tv_ctx.new_page()
    watch(tv, "tv")
    base = serve_static(str(ROOT / "src"))
    url = "%s/index.html?%shub=%s" % (base, "lang=ru&" if LANG == "ru" else "", HUB)
    tv.goto(url)
    tv.wait_for_function("() => TV.current() && TV.current().name === 'home'")
    tv.wait_for_timeout(400)

    print("== the setup: a room, two phones")
    tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"daily\"]'))")
    tv.keyboard.press("ArrowDown"); tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    tv.wait_for_function("() => TV.current().name === 'modes'")
    for _ in range(8):
        if focus_id(tv) == "m-duel":
            break
        tv.keyboard.press("ArrowDown" if focus_id(tv) not in ("m-speed",) else "ArrowRight")
    if focus_id(tv) != "m-duel":
        tv.keyboard.press("ArrowRight")
    check(focus_id(tv) == "m-duel", "modes: the Duel tile is reached with the arrows", focus_id(tv))
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "duel"), "the duel setup opens")
    code = wait(lambda: tv.evaluate("() => FiveLettersDuel.hub().code"), 10)
    check(code and len(code) >= 4, "a room is created on the hub (%s)" % code)
    check(wait(lambda: tv.evaluate("() => !!document.querySelector('.fl-qr svg')")), "the QR code is shown")
    check(wait(lambda: L("можно", "ready") in tv.evaluate("() => TV.current().root.querySelector('.fl-hubchip').textContent")), "the chip says the phones can join")
    phones = [Phone(browser, iphone, NAMES[0]), Phone(browser, iphone, NAMES[1])]
    for p in phones:
        p.join(code)
    check(wait(lambda: len(tv.evaluate("() => FiveLettersDuel.lineup()")) == 2 and all(x["phone"] for x in tv.evaluate("() => FiveLettersDuel.lineup()")), 10),
          "two phones joined: two players, no remote players added", tv.evaluate("() => FiveLettersDuel.lineup()"))
    names = tv.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-duel-chip .fl-duel-name'), e => e.textContent)")
    check(names == ["1. " + NAMES[0], "2. " + NAMES[1]], "the setup lists the phone players in join order", names)
    check(all(wait(lambda p=p: L("Ждём", "Waiting") in p.body()) for p in phones), "the phones wait for the TV")
    shot(tv, "9f-duel-phones-setup")
    tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game"), "Start opens the board")
    d = tv_state(tv)
    target = norm(tv, d["cur"]["answer"])
    n = d["len"]

    print("== turns from the phones")
    a, b = phones
    check(wait(lambda: a.kind() == "text"), "%s (first turn) gets a text field" % a.name)
    check(L("Твой ход", "Your turn") in a.title() and target[0].upper() in a.text(), "the field says it is their turn and gives the first letter (%s / %s)" % (a.title(), a.text()))
    check(wait(lambda: b.kind() == "msg" and a.name in b.title()), "%s sees whose turn it is (%s)" % (b.name, b.title()))
    a.send("zzzzz" if LANG == "en" else "ъъъъъ")
    check(wait(lambda: a.kind() == "text" and L("словаре", "word list") in a.title(), 6), "a word that is not in the list is refused on the phone (%s)" % a.title())
    check(tv_state(tv)["turn"] == 0 and tv_state(tv)["cur"]["guesses"] == [], "the refused word does not count, the turn stays")
    a.send("hello" if LANG == "ru" else "слово")
    check(wait(lambda: L("русские", "English") in a.title(), 6), "letters of the other alphabet are refused (%s)" % a.title())
    w1 = wrong(tv, n, target)
    a.send(w1.upper())
    check(wait(lambda: tv_state(tv)["cur"]["guesses"] == [w1], 6), "the word from the phone is played on the TV (%s)" % w1)
    check(wait(lambda: tv_state(tv)["turn"] == 1), "the turn passes to %s" % b.name)
    check(wait(lambda: b.kind() == "text"), "%s now has the text field" % b.name)
    check(wait(lambda: a.kind() == "msg" and ("🟩" in a.text() or "⬛" in a.text() or "🟨" in a.text())), "%s sees the board as coloured squares" % a.name, a.text())
    check(w1.upper() in a.text(), "the board on the phone has the word that was played")
    shot(tv, "9g-duel-phones-turn")
    b.page.screenshot(path=str(SHOTS / "9g-duel-phone-turn.png"))
    a.page.screenshot(path=str(SHOTS / "9g-duel-phone-wait.png"))

    print("== the TV remote types for the player whose turn it is")
    w2 = wrong(tv, n, target, [w1])
    tv.wait_for_timeout(300)
    type_word(tv, w2)
    check(wait(lambda: tv_state(tv)["cur"]["guesses"] == [w1, w2] and tv_state(tv)["cur"]["by"] == [0, 1], 6), "the remote's word counts for %s" % b.name)
    check(wait(lambda: a.kind() == "text"), "back to %s" % a.name)

    print("== a TV reload mid-round")
    tv.reload()
    tv.wait_for_function("() => TV.current() && TV.current().name === 'home'")
    tv.wait_for_timeout(400)
    sub = tv.evaluate("() => { TV.go('modes'); return TV.current().root.querySelector('[data-id=\"m-duel\"] .tv-tile-sub').textContent; }")
    check(L("Продолжить: раунд 1", "Continue: round 1") in sub, "the Duel tile offers to continue (%s)" % sub)
    tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"m-duel\"]'))")
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "game"), "the duel comes back on the board")
    check(tv_state(tv)["cur"]["guesses"] == [w1, w2], "both words are still on the board")
    check(wait(lambda: tv.evaluate("() => FiveLettersDuel.hub().code") == code, 10), "the same room is resumed (%s)" % code)

    print("== the right word scores")
    a_ok = wait(lambda: a.kind() == "text", 8)
    check(a_ok, "%s has the field again after the reload" % a.name)
    a.send(target)
    check(wait(lambda: tv_state(tv)["scores"] == [4, 0], 8), "%s scores 4 on the third try" % a.name, tv_state(tv)["scores"])
    check(wait(lambda: L("угадывает! +4", "got it! +4") in tv.evaluate("() => TV.current().root.querySelector('.fl-msg').textContent")), "the TV says who got it")
    check(wait(lambda: a.kind() == "msg" and L("Ты угадал", "You got it") in a.title()), "the winner's phone says so (%s)" % a.title())
    check(wait(lambda: b.kind() == "msg" and target.upper() in b.text()), "the other phone shows the word")
    shot(tv, "9h-duel-phones-scored")
    a.page.screenshot(path=str(SHOTS / "9h-duel-phone-won.png"))
    tv.keyboard.press("Enter")
    check(wait(lambda: tv_state(tv)["round"] == 2), "OK on the TV starts round 2")
    check(tv_state(tv)["turn"] == 1, "round 2 is started by %s" % b.name)
    check(wait(lambda: b.kind() == "text"), "%s has the field in round 2" % b.name)

    print("== a late phone, the end")
    c = Phone(browser, iphone, NAMES[2])
    c.join(code)
    check(wait(lambda: L("следующей", "next one") in c.body(), 8), "a phone that joins mid-duel waits for the next one")
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back asks before leaving the duel")
    tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "duel-end"), "ending the duel shows the final")
    check(L("побеждает", "wins") in tv.evaluate("() => TV.current().root.textContent") and a.name in tv.evaluate("() => TV.current().root.querySelector('h1').textContent"), "the final names %s" % a.name)
    check(wait(lambda: a.kind() == "msg" and L("Победа", "You win") in a.title()), "the winner's phone shows the win")
    check(wait(lambda: b.kind() == "msg" and "2" in b.title()), "the other phone shows its place (%s)" % b.title())
    shot(tv, "9i-duel-phones-final")
    tv.keyboard.press("Enter")                          # «Another duel»
    check(wait(lambda: tv.evaluate("() => TV.current().name") == "duel"), "«Another duel» goes back to the setup, the room stays")
    check(wait(lambda: len(tv.evaluate("() => FiveLettersDuel.lineup()")) == 3), "all three phones are in the new lineup")
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.current().name") in ("modes", "home")), "Back from the setup leaves it")
    def gone():
        try:
            urllib.request.urlopen(HUB + "/api/rooms/" + code, timeout=1).read()
            return False
        except urllib.error.HTTPError as e:
            return e.code in (404, 410)
    check(wait(gone, 6) and tv.evaluate("() => FiveLettersDuel.room()") is None, "Back from the setup closes the room on the hub")
    check(wait(lambda: L("завершена", "is over") in a.ev("() => document.body.innerText"), 8), "the phones learn the room is closed", a.ev("() => document.body.innerText")[:80])
    browser.close()


def main():
    tmp = tempfile.mkdtemp(prefix="fl-duel-hub-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            run(pw)
    finally:
        if hub.poll() is None:
            hub.terminate()
            try:
                hub.wait(3)
            except Exception:
                hub.kill()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors on the TV or the phones")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed (hub: %s)" % (len(results), len(bad), HUBKIND))
    for l in bad:
        print("   FAILED: " + l)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
