#!/usr/bin/env python3
"""End-to-end test of the phone party mode of «Гео» against a real local hub.

    python3 tests/test_party.py

Starts party/server.py on 127.0.0.1:8950 (temporary state and data folders) with this game's
packs/ folder and a fake SPARQL endpoint, so the hub really builds the `countries` pack and the
game really loads it. Then: one TV page (file://, keyboard only) + emulated phones (iPhone-size
viewport with touch) through a full game: join, answers, speed bonus, a phone reload mid-question,
a late joiner, a question that times out, a TV reload (host resume), a phone that leaves, the
podium, a second round, closing the room, and the hub dying.
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T          # explore(), go_to(), layout checks, shot()

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT.parent / "party" / "server.py"
PORT = 8950
HUB = "http://127.0.0.1:%d" % PORT
LANG, EN, tr = T.LANG, T.EN, T.T                  # python3 tests/test_party.py [ru]  (English by default)
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB + ("&lang=ru" if LANG == "ru" else "")
SHOTS = T.SHOTS
TMP = tempfile.mkdtemp(prefix="geo-party-")
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
check = T.check
errors = T.errors
hub_proc = None


# ---------------------------------------------------------------- fake Wikidata
src = (ROOT / "src" / "data-countries.js").read_text(encoding="utf-8")
BUNDLED = json.loads(src[src.index("var GEO_COUNTRIES = ") + len("var GEO_COUNTRIES = "):].rstrip().rstrip(";"))


def sparql_doc():
    rows = []
    for n, it in enumerate(BUNDLED["items"]):
        name = "Республика Вануату" if it["iso"] == "VU" else it["name"]      # a visible difference from the bundled set
        name_en = "Republic of Vanuatu" if it["iso"] == "VU" else it["name_en"]
        caps_en = it.get("capitals_en") or [it["capital_en"]]
        for i, cap in enumerate(it.get("capitals") or [it["capital"]]):
            rows.append({"country": {"type": "uri", "value": "http://www.wikidata.org/entity/Q%d" % (1000 + n)},
                         "countryLabel": {"type": "literal", "xml:lang": "ru", "value": name}, "iso": {"type": "literal", "value": it["iso"]},
                         "countryEn": {"type": "literal", "xml:lang": "en", "value": name_en},
                         "capitalEn": {"type": "literal", "xml:lang": "en", "value": caps_en[min(i, len(caps_en) - 1)]},
                         "capital": {"type": "uri", "value": "http://www.wikidata.org/entity/Q%d" % (90000 + n * 10 + i)},
                         "capitalLabel": {"type": "literal", "xml:lang": "ru", "value": cap},
                         "capitalRank": {"type": "uri", "value": "http://wikiba.se/ontology#NormalRank"},
                         "population": {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#decimal", "value": str(it["population"])}})
    return {"head": {"vars": []}, "results": {"bindings": rows}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        out = json.dumps(sparql_doc()).encode()
        self.send_response(200); self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out)
    do_GET = do_POST


def http(path, timeout=3):
    with urllib.request.urlopen(HUB + path, timeout=timeout) as r:
        return r.status, json.loads(r.read().decode())


def wait(fn, timeout=8.0, step=0.06):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    return None


def start_hub(fake_url):
    global hub_proc
    hub_proc = subprocess.Popen([sys.executable, str(SERVER), "--host", "127.0.0.1", "--port", str(PORT),
                                 "--state", os.path.join(TMP, "state.json"), "--packs-dir", str(ROOT / "packs"),
                                 "--data-dir", os.path.join(TMP, "data"), "--sparql-url", fake_url, "--fetch-interval", "0"],
                                stdout=open(os.path.join(TMP, "hub.log"), "a"), stderr=subprocess.STDOUT)
    ok = wait(lambda: http("/health")[1].get("ok"), 10)
    assert ok, "hub did not start (see %s/hub.log)" % TMP


def stop_hub():
    global hub_proc
    if hub_proc and hub_proc.poll() is None:
        hub_proc.send_signal(signal.SIGTERM)
        try:
            hub_proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            hub_proc.kill()
    hub_proc = None


def party(tv, expr):
    return tv.evaluate("() => { const P = GeoUI.screens.party, S = P.S; return %s; }" % expr)


def tv_page(browser):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if (m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text) else None)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.goto(URL)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    return ctx, page


def join(browser, code, name):
    ctx = browser.new_context(**IPHONE)
    ph = ctx.new_page()
    ph.on("pageerror", lambda e: errors.append("phone pageerror: " + str(e)))
    ph.goto("%s/?r=%s" % (HUB, code))
    wait(lambda: ph.input_value("#code") == code)
    ph.fill("#name", name)
    ph.tap("#go")
    return ph


def buttons(ph):
    return ph.locator(".opts .btn")


def tap_answer(ph, index):
    wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() == 4, 6)
    buttons(ph).nth(index).tap()


def correct(tv):
    return party(tv, "S.qs[S.qi].correct")


def shot(page, name, wait_ms=350):
    page.wait_for_timeout(wait_ms)
    page.screenshot(path=str(SHOTS / (name + ".png")))


def wait_question(tv, qi, phones):
    ok = wait(lambda: party(tv, "P.view === 'question' && S.phase === 'question' && S.qi === %d" % qi), 14)
    check(ok, "TV shows question %d" % (qi + 1))
    check(wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones), 8), "question %d reached every phone" % (qi + 1))
    check(party(tv, "P.started && P.liveImgs === 0 && P.startedAt >= P.askedAt"), "question %d: sent to phones and clock started with the picture loaded" % (qi + 1))


def to_next(tv):
    """After the reveal: OK shows the scoreboard at once, OK again goes on."""
    check(wait(lambda: party(tv, "S.phase === 'reveal'"), 30), "reveal reached")
    tv.wait_for_timeout(250)
    tv.keyboard.press("Enter")
    check(wait(lambda: party(tv, "P.view === 'board'"), 5), "scoreboard shown")
    tv.wait_for_timeout(320)                 # past the bounce guard of the board
    tv.keyboard.press("Enter")


def labels(ph):
    return ph.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")


def to_next_phones(tv, phones, qi):
    """1.0.1 «По OK» with phones: «Дальше» on most phones -> scoreboard, then its button on most phones -> next."""
    check(wait(lambda: party(tv, "S.phase === 'reveal'"), 30), "q%d: reveal reached" % (qi + 1))
    need = (len(phones) + 1) // 2
    check(wait(lambda: all(labels(ph) == [tr("Дальше", "Next")] for ph in phones)), "q%d: every phone has «Дальше»" % (qi + 1))
    check(wait(lambda: tr("Дальше с телефонов: 0 из %d" % need, "Next from phones: 0 of %d" % need) in tv.inner_text(".q-prompt")), "q%d: the TV shows «… 0 of %d»" % (qi + 1, need))
    for ph in phones[:need]:
        ph.locator("#view .nextbox .btn").tap()
    check(wait(lambda: party(tv, "P.view === 'board'"), 5), "q%d: %d phones -> scoreboard" % (qi + 1, need))
    label = tv.inner_text('[data-id="next"]').strip()
    check(wait(lambda: all(labels(ph) == [label] for ph in phones)), "q%d: phones get the board's button «%s»" % (qi + 1, label))
    shot(tv, "55b-board-vote"); shot(phones[0], "55c-phone-board-next")
    for ph in phones[:need]:
        ph.locator("#view .nextbox .btn").tap()
    check(wait(lambda: party(tv, "S.qi === %d" % (qi + 1)), 5), "q%d: %d phones -> next question" % (qi + 1, need))


def to_next_ok(tv, qi):
    """«По кнопке OK»: nothing moves by itself; OK -> scoreboard, OK -> next question."""
    check(wait(lambda: party(tv, "S.phase === 'reveal'"), 30), "q%d: reveal reached" % (qi + 1))
    tv.wait_for_timeout(3800)
    check(party(tv, "S.phase === 'reveal' && P.view === 'question'") and tr("OK — счёт", "OK — scores") in tv.inner_text(".q-prompt"), "q%d «По OK»: the reveal waits (3.8 s), the TV says «OK — счёт»" % (qi + 1))
    tv.keyboard.press("Enter")
    check(wait(lambda: party(tv, "P.view === 'board'"), 3), "q%d «По OK»: OK -> scoreboard" % (qi + 1))
    label = tv.inner_text('[data-id="next"]')
    check("·" not in label, "q%d «По OK»: no countdown on the button (%s)" % (qi + 1, label.strip()))
    tv.wait_for_timeout(3000)
    check(party(tv, "P.view === 'board' && S.qi === %d" % qi), "q%d «По OK»: the scoreboard waits too" % (qi + 1))
    tv.keyboard.press("Enter")


def auto_pace(tv, qi, reveal, board, label):
    """reveal -> scoreboard -> next question with no key pressed; gaps measured on the page clock."""
    check(wait(lambda: party(tv, "S.phase === 'reveal'"), 30), "q%d: reveal reached" % (qi + 1))
    check(wait(lambda: party(tv, "P.view === 'board'"), reveal / 1000 + 3), "q%d %s: scoreboard by itself" % (qi + 1, label))
    g1 = party(tv, "P.boardAt - P.revealAt")
    check(reveal - 50 <= g1 <= reveal + 450, "q%d %s: reveal stayed %d ms (want ~%d)" % (qi + 1, label, g1, reveal))
    btn = tv.inner_text('[data-id="next"]')
    check(("· %d" % -(-board // 1000)) in btn or ("· %d" % (board // 1000)) in btn, "q%d %s: the button counts down (%s)" % (qi + 1, label, btn.strip()))
    check(wait(lambda: party(tv, "P.view === 'question' && S.qi === %d" % (qi + 1)), board / 1000 + 3), "q%d %s: next question by itself" % (qi + 1, label))
    g2 = party(tv, "P.askedAt - P.boardAt")
    check(board - 50 <= g2 <= board + 450, "q%d %s: scoreboard stayed %d ms (want ~%d)" % (qi + 1, label, g2, board))


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    print("== language under test:", LANG)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    fake_url = "http://127.0.0.1:%d/sparql" % httpd.server_address[1]
    start_hub(fake_url)
    check(wait(lambda: http("/packs/countries.json")[0] == 200, 20), "hub built the countries pack from (fake) Wikidata")
    idx = http("/packs")[1]
    mine = [p for p in idx["packs"] if p["name"] == "countries"][0]
    check(mine["status"] == "ok" and mine["count"] == 193 and not mine.get("problems"), "pack status ok, 193 items, no problems", mine)
    print("      pack size on the hub: %d bytes" % mine["bytes"])

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, tv = tv_page(browser)

        print("== data from the hub")
        check(wait(lambda: tv.evaluate("() => GeoCore.source() === 'hub' && GeoCore.packCount() === 193")), "game uses the hub pack (193 countries)")
        check(tv.evaluate("() => GeoCore.country('VU').name") == tr("Республика Вануату", "Republic of Vanuatu"), "a name that differs on the hub is shown from the hub")
        check(wait(lambda: tr("Каждый отвечает", "Everyone answers") in tv.inner_text('[data-id="party"]')), "home: phone mode available")
        T.go_to(tv, "settings"); tv.keyboard.press("Enter")
        check(wait(lambda: tr("на связи", "online") in tv.inner_text('[data-id="hub"]')) and tr("с хаба, свежие (193)", "from the hub, fresh (193)") in tv.inner_text(".set-info"), "settings: hub on line, data from the hub")
        shot(tv, "40-settings-hub-online")
        tv.keyboard.press("Escape")

        print("== lobby")
        T.go_to(tv, "party"); tv.keyboard.press("Enter")
        check(wait(lambda: party(tv, "P.view === 'lobby'")), "lobby opened")
        code = party(tv, "P.room.code")
        check(len(code) == 4 and tv.inner_text(".lobby-code").strip() == code, "room code shown (%s)" % code)
        qr = tv.evaluate("() => { const r = document.querySelector('.lobby-qr svg').getBoundingClientRect(); return [r.width, r.height]; }")
        check(qr[0] >= 340 and qr[1] >= 340, "QR code is %dx%d px" % (qr[0], qr[1]))
        check("127.0.0.1:%d" % PORT in tv.inner_text(".lobby-join"), "address shown next to the QR code")
        check(tv.locator('[data-id="start"].is-disabled').count() == 1, "«Начать игру» disabled with no players")
        T.layout_ok(tv, "lobby empty"); shot(tv, "41-lobby-empty")
        T.explore(tv, "lobby empty")
        check(tv.evaluate("() => !TV.focused() || TV.focused().getAttribute('data-id') !== 'start'"), "the disabled start button cannot be focused")

        names = ["Аня", "Борис", "Вера"] if not EN else ["Anna", "Ben", "Vera"]
        phones = [join(browser, code, n) for n in names]
        check(wait(lambda: tv.locator(".lobby-players .pchip").count() == 3), "TV shows three players")
        check(wait(lambda: all(ph.locator(".lobby").count() == 1 for ph in phones)), "phones show the lobby view")
        check(tv.locator('[data-id="start"].is-disabled').count() == 0, "start enabled once somebody joined")
        T.layout_ok(tv, "lobby"); shot(tv, "42-lobby-players"); shot(phones[0], "43-phone-lobby")
        T.explore(tv, "lobby")
        T.go_to(tv, "ptype-mix"); tv.keyboard.press("Enter")
        T.go_to(tv, "pdiff-hard"); tv.keyboard.press("Enter")
        T.go_to(tv, "pdiff-medium"); tv.keyboard.press("Enter")
        check(party(tv, "S.cfg.type === 'mix' && S.cfg.diff === 'medium'"), "lobby settings changed with the remote")
        check(tv.locator('[data-id="pafter-now"].is-selected').count() == 1, "lobby: «После ответа» shows the default «Сразу»")
        T.go_to(tv, "pafter-s3"); tv.keyboard.press("Enter")
        check(tv.evaluate("() => GeoUI.settings.after") == "s3" and tv.evaluate("() => TV.store.get('settings').after") == "s3", "lobby: «После ответа» = 3 с, saved like the settings screen")
        shot(tv, "42b-lobby-pace")
        T.go_to(tv, "start"); tv.keyboard.press("Enter")

        print("== question 1: answers, speed bonus, reveal, scoreboard")
        wait_question(tv, 0, phones)
        check(party(tv, "S.qs.length") == 10, "ten questions")
        c = correct(tv)
        T.layout_ok(tv, "party question"); shot(tv, "44-party-question"); shot(phones[0], "45-phone-question")
        check(tv.locator(".popt").count() == 4 and [phones[0].locator(".opts .btn").nth(i).inner_text().strip() for i in range(4)] == party(tv, "S.qs[S.qi].options"), "phone buttons = the four answers on the TV, same order")
        tap_answer(phones[0], c)
        check(wait(lambda: tv.locator(".p-strip .pchip.is-done").count() == 1), "TV marks who has answered")
        shot(tv, "46-party-one-answered", 200)
        tv.wait_for_timeout(1500)
        tap_answer(phones[1], (c + 1) % 4)
        check(party(tv, "S.phase") == "question", "no reveal before everybody has answered")
        tap_answer(phones[2], c)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "reveal as soon as all phones answered")
        ids = party(tv, "P.room.players().map(p => p.id)")
        sc = party(tv, "P.room.players().map(p => S.scores[p.id].pts)")
        check(sc[0] > sc[2] > 100 and sc[1] == 0, "faster right answer scores more, wrong scores nothing %s" % sc)
        check(tv.locator(".popt.is-good").count() == 1 and tv.locator(".clue-answer.is-on").count() == 1, "TV shows the right answer and names the country")
        check(wait(lambda: all(ph.locator(".result").count() == 1 for ph in phones)), "every phone shows its result")
        T.layout_ok(tv, "party reveal"); shot(tv, "47-party-reveal"); shot(phones[0], "48-phone-right"); shot(phones[1], "49-phone-wrong")
        check(wait(lambda: party(tv, "P.view === 'board'"), 6), "scoreboard appears by itself")
        check(tv.locator(".board-row").count() == 3 and tv.locator(".board-row").first.inner_text().find(names[0]) >= 0, "scoreboard: three rows, the leader first")
        T.layout_ok(tv, "party board"); shot(tv, "50-party-board"); T.explore(tv, "party board")
        tv.keyboard.press("Enter")

        print("== question 2: a phone reloads before answering")
        wait_question(tv, 1, phones)
        c = correct(tv)
        phones[1].reload()
        check(wait(lambda: phones[1].locator(".opts .btn:not(:disabled)").count() == 4, 8), "reloaded phone is back in the question without a form")
        tap_answer(phones[1], c); tap_answer(phones[0], c); tap_answer(phones[2], (c + 2) % 4)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "all three answers counted after the reload")
        check(party(tv, "P.room.players().length") == 3 and party(tv, "S.scores['%s'].pts" % ids[1]) > 100, "the reloaded phone kept its identity and scored")
        to_next(tv)

        print("== question 3: a late joiner, and one player who does not answer (timer runs out)")
        wait_question(tv, 2, phones)
        c = correct(tv)
        tv.wait_for_timeout(2500)
        late = join(browser, code, tr("Гоша", "George"))
        check(wait(lambda: late.locator(".opts .btn:not(:disabled)").count() == 4, 8), "late joiner gets the current question")
        check(wait(lambda: tv.locator(".p-strip .pchip").count() == 4), "TV shows the fourth player")
        tap_answer(late, c); tap_answer(phones[0], c); tap_answer(phones[1], c)
        tv.wait_for_timeout(1200)
        check(party(tv, "S.phase") == "question", "still waiting for the player who has not answered")
        check(wait(lambda: tv.locator(".q-top .tv-num.is-urgent").count() == 1, 20), "TV countdown turns urgent")
        shot(tv, "51-party-urgent", 100)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 12), "reveal when the time is up")
        check(wait(lambda: any(w in phones[2].inner_text("#view") for w in ("Нет ответа", "Время", "No answer", "Time"))), "the silent phone is told it gave no answer", phones[2].inner_text("#view"))
        late_id = party(tv, "P.room.players()[3].id")
        lp = party(tv, "S.scores['%s'].pts" % late_id)
        check(100 < lp <= 200, "late joiner scored (%s)" % lp)
        phones.append(late)
        shot(phones[2], "52-phone-no-answer")
        to_next(tv)

        print("== question 4: the TV app restarts in the middle (host resume)")
        wait_question(tv, 3, phones)
        before = party(tv, "JSON.stringify(S.scores)")
        tap_answer(phones[0], correct(tv))
        tv.reload()
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        check(wait(lambda: tr("незаконченная", "unfinished") in tv.inner_text('[data-id="party"]')), "home offers to continue the unfinished game")
        shot(tv, "53-home-resume-offer")
        T.go_to(tv, "party"); tv.keyboard.press("Enter")
        check(wait(lambda: party(tv, "P.view === 'lobby' && P.resumeOffer === true")), "same room resumed after the restart")
        check(party(tv, "P.room.code") == code and party(tv, "JSON.stringify(S.scores)") == before, "same code, scores kept")
        check(wait(lambda: tv.locator(".lobby-players .pchip").count() == 4), "all four players still in the room")
        T.layout_ok(tv, "lobby resume"); T.explore(tv, "lobby resume")
        T.go_to(tv, "pafter-ok"); tv.keyboard.press("Enter")
        check(tv.evaluate("() => GeoUI.settings.after") == "ok", "resumed lobby: «После ответа» = По OK")
        shot(tv, "54-lobby-resumed")
        T.go_to(tv, "start"); tv.keyboard.press("Enter")
        wait_question(tv, 3, phones)
        check(party(tv, "S.qi") == 3, "the interrupted question is asked again")
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 6), "q4: reveal")
        tv.wait_for_timeout(300)
        shot(tv, "54b-party-reveal-ok-mode")
        to_next_ok(tv, 3)

        print("== question 5: a phone leaves for good")
        wait_question(tv, 4, phones)
        gone = phones.pop(1)
        gone.context.close()
        check(wait(lambda: party(tv, "P.room.players().filter(p => p.online).length === 3"), 6), "TV notices the phone that left")
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "the round does not wait for a phone that is gone")
        to_next_phones(tv, phones, 4)

        print("== question 6: the TV restarts during the reveal; «Сразу» from here on")
        wait_question(tv, 5, phones)
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "q6: reveal")
        sc6 = party(tv, "JSON.stringify(S.scores)")
        tv.reload()
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        check(wait(lambda: tr("незаконченная", "unfinished") in tv.inner_text('[data-id="party"]')), "home offers to continue (restart during the reveal)")
        T.go_to(tv, "party"); tv.keyboard.press("Enter")
        check(wait(lambda: party(tv, "P.view === 'lobby' && P.resumeOffer === true")), "resumed after a restart during the reveal")
        check(party(tv, "JSON.stringify(S.scores)") == sc6, "points of the revealed question are kept")
        T.go_to(tv, "pafter-now"); tv.keyboard.press("Enter")
        check(tv.evaluate("() => GeoUI.settings.after") == "now", "resumed lobby: «После ответа» = Сразу")
        T.go_to(tv, "start"); tv.keyboard.press("Enter")

        print("== question 7: «Сразу» — reveal 1.5 s, scoreboard 2.5 s, no key pressed")
        wait_question(tv, 6, phones)
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        auto_pace(tv, 6, 1500, 2500, "Сразу")

        print("== question 8: OK hammered on the TV during the reveal")
        wait_question(tv, 7, phones)
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "q8: reveal")
        for _ in range(10):
            tv.keyboard.press("Enter"); tv.wait_for_timeout(35)
        check(wait(lambda: party(tv, "P.view === 'question' && S.qi === 8"), 3), "OK mash: reveal -> board -> question 9")
        tv.wait_for_timeout(400)
        check(party(tv, "P.view === 'question' && S.phase === 'question' && S.qi === 8"), "OK mash: question 9 is not skipped")

        print("== questions 9-10 and the podium")
        for qi in range(8, 10):
            wait_question(tv, qi, phones)
            c = correct(tv)
            tap_answer(phones[0], c)
            tv.wait_for_timeout(250)
            tap_answer(phones[1], c if qi % 2 else (c + 1) % 4)
            tap_answer(phones[2], (c + 3) % 4)
            if qi == 9:
                check(wait(lambda: party(tv, "S.phase === 'reveal'"), 5), "last reveal")
                tv.keyboard.press("Enter")
                check(wait(lambda: tr("Итоги", "Results") in tv.inner_text('[data-id="next"]')), "last scoreboard offers «Итоги»")
                shot(tv, "55-party-last-board", 120)
                check(party(tv, "P.view === 'board'"), "still on the last scoreboard")
                tv.wait_for_timeout(200)
                tv.keyboard.press("Enter")
            else:
                to_next(tv)
        check(wait(lambda: party(tv, "P.view === 'final'")), "podium shown")
        check(names[0] in tv.inner_text(".pod--1") and tv.locator(".pod").count() == 3, "winner on the top step, three steps")
        check(wait(lambda: phones[0].locator(".msg.good").count() == 1 and tr("Победа", "You won") in phones[0].inner_text("#view")), "winner's phone says «Победа!»")
        check(wait(lambda: tr("место", "place") in phones[2].inner_text("#view")), "other phones show their place")
        T.layout_ok(tv, "podium"); shot(tv, "56-podium"); shot(phones[0], "57-phone-winner"); shot(phones[2], "58-phone-place")
        T.explore(tv, "podium")

        want = [tr("Ещё раунд", "Another round"), tr("Закончить", "Finish")]
        check(wait(lambda: all(labels(ph) == want for ph in phones)), "podium: phones show «Ещё раунд» / «Закончить»")
        check(wait(lambda: tr("нужно", "needed") in tv.inner_text(".podium-buttons")), "podium: the vote line by the buttons")

        print("== another round, then close the room")
        check(T.focus_id(tv) == "again", "«Ещё раунд» focused")
        tv.keyboard.press("Enter")
        check(wait(lambda: party(tv, "P.view === 'lobby' && S.phase === 'lobby'")), "back in the lobby for another round")
        check(party(tv, "Object.keys(S.scores).every(k => S.scores[k].pts === 0)"), "scores reset")
        check(wait(lambda: all(ph.locator(".lobby").count() == 1 for ph in phones)), "phones back in the lobby view")
        T.go_to(tv, "pafter-s1"); tv.keyboard.press("Enter")
        check(tv.evaluate("() => GeoUI.settings.after") == "s1", "lobby: «После ответа» = 1 с")
        T.go_to(tv, "start"); tv.keyboard.press("Enter")
        wait_question(tv, 0, phones)
        c = correct(tv)
        for ph in phones:
            tap_answer(ph, c)
        auto_pace(tv, 0, 2000, 4000, "1 с")
        wait_question(tv, 1, phones)
        tv.keyboard.press("Escape")
        tv.wait_for_selector(".tv-dialog")
        check(tr("Завершить игру", "End the game") in tv.inner_text(".tv-dialog"), "Back during a party game asks first")
        shot(tv, "59-party-quit-dialog")
        tv.keyboard.press("Escape")
        check(tv.locator(".tv-dialog").count() == 0 and party(tv, "S.phase") == "question", "Back closes the dialog, the game goes on")
        tv.keyboard.press("Escape"); tv.wait_for_selector(".tv-dialog")
        tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
        check(wait(lambda: T.screen(tv) == "home"), "«Завершить» returns home")
        check(tv.evaluate("() => TV.store.get('party', null)") is None, "party state cleared")
        check(wait(lambda: all(not ph.locator("#join").is_hidden() for ph in phones), 6), "phones are sent back to the join screen")
        check(wait(lambda: http("/health")[1]["rooms"] == 0), "room closed on the hub")

        print("== the hub dies")
        T.go_to(tv, "party"); tv.keyboard.press("Enter")
        check(wait(lambda: party(tv, "P.view === 'lobby'")), "new room")
        stop_hub()
        check(wait(lambda: tv.locator(".hub-badge:not(.is-hidden)").count() == 1, 20), "TV shows «Хаб не отвечает…» when the hub goes away")
        shot(tv, "60-lobby-hub-lost")
        tv.keyboard.press("Escape")
        tv.wait_for_selector(".tv-dialog")
        tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
        check(wait(lambda: T.screen(tv) == "home"), "the room can still be left with the hub down")
        # the home screen still believes the hub is there (checked < 30 s ago): entering must fail gracefully
        tv.keyboard.press("Enter") if T.focus_id(tv) == "party" else (T.go_to(tv, "party"), tv.keyboard.press("Enter"))
        ok = wait(lambda: (T.screen(tv) == "party" and party(tv, "P.view === 'offline'")) or tv.locator(".tv-dialog").count() == 1, 25)
        check(ok, "entering the phone mode with a dead hub explains what is wrong")
        T.layout_ok(tv, "party offline"); shot(tv, "61-party-hub-unreachable")
        if T.screen(tv) == "party":
            T.explore(tv, "party offline")
            tv.keyboard.press("Escape")
        else:
            tv.keyboard.press("Escape")
        check(wait(lambda: T.screen(tv) == "home" and tv.locator(".tv-dialog").count() == 0), "Back returns home")
        tv.keyboard.press("ArrowLeft"); tv.keyboard.press("ArrowLeft"); tv.keyboard.press("ArrowLeft")
        T.go_to(tv, "free"); tv.keyboard.press("Enter")
        check(T.screen(tv) == "setup", "the rest of the game still works")
        tv.keyboard.press("Enter")
        check(T.screen(tv) == "game" and tv.evaluate("() => GeoCore.source()") == "hub", "a round starts with the data loaded earlier")

        print("== next start with the hub down: data from the TV's own cache")
        tv.reload()
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        check(wait(lambda: tv.evaluate("() => GeoCore.source()") == "cache", 8), "with the hub down the last copy stored on the TV is used")
        check(tv.evaluate("() => GeoCore.country('VU').name") == tr("Республика Вануату", "Republic of Vanuatu"), "cached data is the hub's data")
        check(wait(lambda: tr("Недоступно", "Unavailable") in tv.inner_text('[data-id="party"]'), 8), "phone mode shown as unavailable")
        T.go_to(tv, "settings"); tv.keyboard.press("Enter")
        check(wait(lambda: tr("сохранённая копия", "saved copy") in tv.inner_text(".set-info")), "settings say the data is a stored copy")
        shot(tv, "62-settings-cache")

        check(not errors, "no console errors / page errors on the TV or the phones", errors[:4])
        ctx.close()
        browser.close()
    httpd.shutdown()
    print("\nOK: %d checks passed" % len(T.passed))


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(str(e))
        print("console errors:", errors[:5])
        sys.exit(1)
    finally:
        stop_hub()
        shutil.rmtree(TMP, ignore_errors=True)
