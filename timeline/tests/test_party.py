#!/usr/bin/env python3
"""«Хронология» — phone party mode end to end: local hub on 127.0.0.1:8955, TV page (file://),
emulated phones (iPhone 13, touch). Also: content pack from the hub and from the cache.

    python3 tests/test_party.py           # ~4 min; screenshots into shots/
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

from common import GAME, KIT, OFF_SEASON, PARTY, SHOTS, check, clock_script, explore, focus_text, look, passed, screen, url, T, EN, LANG

PORT = 8955
HUB_N = 12 if EN else 14          # hub cards the game takes: 12 good ones (+ two Russian-only ones on a Russian TV)
HUB = "http://127.0.0.1:%d" % PORT
# player names typed on the phones, in the language under test
P1, P2, P3, P4 = ("Anna", "Ben", "Vicky", "George") if EN else ("Аня", "Борис", "Виктория", "Гриша")
TMP = tempfile.mkdtemp(prefix="tl-party-")
STATE = os.path.join(TMP, "state.json")
DATA = os.path.join(TMP, "data")
errors = []
PHASE = ["start"]


def start_hub():
    p = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--host", "127.0.0.1", "--port", str(PORT), "--state", STATE,
                          "--packs-dir", str(GAME / "packs"), "--data-dir", DATA, "--no-build"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    raise RuntimeError("hub did not start")


def stop_hub(p):
    p.terminate()
    try:
        p.wait(timeout=5)
    except Exception:
        p.kill()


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


def watch(page, name, noise=()):
    def on_console(m):
        if m.type == "error" and not any(x in m.text for x in noise):
            errors.append((PHASE[0], name, m.text))
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append((PHASE[0], name, "PAGEERROR " + str(e))))


def pstate(tv):
    return tv.evaluate("() => { const p = Timeline.party(); return p ? JSON.parse(JSON.stringify(p)) : null; }")


def texts_for(tv):
    """item id -> the text shown on the phone, for the current round."""
    return tv.evaluate("""() => { const p = Timeline.party(), out = {};
        p.cur.ids.forEach(id => { const it = Timeline.byId(id); out[id] = it.d && it.t.length < 40 ? it.t + ' — ' + it.d : it.t; });
        return out; }""")


def rows(phone):
    return phone.locator(".row .lbl").all_inner_texts()


def arrange(phone, want_texts):
    """Tap the up arrows until the rows are in the wanted order, then «Готово»."""
    n = len(want_texts)
    wait(lambda: phone.locator(".row").count() == n and phone.locator(".mv.up").count() == n)
    for i in range(n):
        now = rows(phone)
        j = now.index(want_texts[i])
        while j > i:
            try:
                phone.locator(".row").nth(j).locator(".mv.up").tap(timeout=8000)
            except Exception:
                phone.screenshot(path=os.path.join(TMP, "arrange-failed.png"))
                print("arrange failed; phone html:", phone.inner_html("#app")[:3000], "\nscreenshot:", os.path.join(TMP, "arrange-failed.png"))
                raise
            j -= 1
    assert rows(phone) == want_texts, (rows(phone), want_texts)
    phone.locator("#view > .btn.primary").tap()


def expected_points(order_ids, correct):
    hits = sum(1 for a, b in zip(order_ids, correct) if a == b)
    return hits + (2 if hits == len(correct) else 0)


def join(phone, code, name):
    phone.goto("%s/?r=%s" % (HUB, code))
    phone.fill("#name", name)
    phone.tap("#go")


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    os.makedirs(DATA)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(GAME)], stdout=subprocess.DEVNULL)

    # a small pre-built pack for the hub to serve (as if built from Wikidata): 12 good cards + junk the game must refuse
    good = [{"id": "Q%d" % (9000 + i), "t": "Тестовое событие хаба №%d" % i, "d": "из набора с хаба", "y": 1200 + 7 * i, "c": "world", "n": 50,
             "t_en": "Test hub event No. %d" % i, "d_en": "from the hub pack"} for i in range(12)]
    junk = [{"id": "Q1", "t": "Событие 1999 года", "y": 1999, "c": "world"},                 # the year in the text
            {"id": "Q2", "t": "Полёт Юрия Гагарина", "y": 1961, "c": "space"},              # same text as a bundled card
            {"id": "Q3", "t": "Что-то без категории", "y": 1900, "c": "politics"},
            {"id": "Q4", "t": "Only latin text", "y": 1900, "c": "world"},
            {"id": "Q5", "t": "Год из будущего", "y": 2999, "c": "world"},
            {"id": "Q6", "t": "Год строкой", "y": "1900", "c": "world"},
            {"id": "Q7", "t": "Запуск «Вояджер-1»", "d": "космический аппарат", "y": 1977, "c": "space"},  # same hall + year as a bundled card
            {"id": "Q8", "t": "Летние Олимпийские игры", "d": "город — Москва", "y": 1980, "c": "sport"},    # the sport hall is gone
            {"id": "Q9", "t": "Только по-русски", "y": 1300, "c": "world"},                               # no English twin: Russian only
            {"id": "Q10", "t": "Событие с плохим английским", "t_en": "Event of 1999", "y": 1999, "c": "world"}]   # English gives the year away
    with open(os.path.join(DATA, "timeline_events.json"), "w", encoding="utf-8") as f:
        json.dump({"version": 2, "categories": [], "items": good + junk}, f, ensure_ascii=False)

    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            iphone = pw.devices["iPhone 13"]
            tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tv_ctx.add_init_script(clock_script(OFF_SEASON))   # out of the New Year season: the classic hall list
            tv = tv_ctx.new_page()
            watch(tv, "tv", noise=("ERR_CONNECTION_REFUSED", "ERR_EMPTY_RESPONSE", "ERR_CONNECTION_RESET", "ERR_INCOMPLETE_CHUNKED", "Scripts may close"))
            names = [P1, P2, P3]
            ctxs = [browser.new_context(**iphone) for _ in range(4)]
            phones = [c.new_page() for c in ctxs]
            for p, n in zip(phones, names + [P4]):
                watch(p, "phone:" + n, noise=("ERR_CONNECTION_REFUSED", "ERR_EMPTY_RESPONSE", "ERR_CONNECTION_RESET", "Failed to load resource", "ERR_INCOMPLETE_CHUNKED"))

            # ------------------------------------------------------------------
            print("\n[1] content pack from the hub")
            PHASE[0] = "pack"
            tv.goto(url(HUB))
            tv.evaluate("() => localStorage.clear()")
            tv.reload()
            check(wait(lambda: tv.evaluate("() => Timeline.src.loaded")), "Party.pack answered")
            src = tv.evaluate("() => Timeline.src")
            nb = tv.evaluate("() => (TV.lang === 'en' ? TIMELINE_BUNDLED_EN : TIMELINE_BUNDLED).items.length")
            check(src["source"] == "hub" and src["extra"] == HUB_N and src["bundled"] == nb, "%d good hub cards merged into the %d bundled ones, junk cards refused" % (HUB_N, nb), src)
            check(tv.evaluate("() => Timeline.pool('world').length") == tv.evaluate("() => (TV.lang === 'en' ? TIMELINE_BUNDLED_EN : TIMELINE_BUNDLED).items.filter(i => i.c === 'world').length") + HUB_N, "the hub cards landed in their category (English: only those with an English twin)")
            check(tv.evaluate("() => !Timeline.pool('space').some(i => i.id === 'Q7')"), "a hub card of the same hall and year as a bundled one is skipped (same event, other words)")
            check(wait(lambda: tv.evaluate("() => Timeline.hub.ok") is True), "Party.available: hub found")
            check(T("Недоступно") not in tv.inner_text('[data-id="party"]'), "phone mode tile is available")
            tv.keyboard.press("ArrowDown"); tv.keyboard.press("ArrowDown"); tv.keyboard.press("Enter")
            check(screen(tv) == "settings" and T("с хаба: +%d" % HUB_N, "from the hub: +%d" % HUB_N) in tv.inner_text('[data-id="data"]') and T("На связи") in tv.inner_text('[data-id="hub"]'), "settings: hub online, +12 events from the hub")
            look(tv, "30-settings-hub-online")
            tv.keyboard.press("Escape")
            tv.keyboard.press("ArrowUp")
            check(T("С телефонами") in focus_text(tv), "focus on «С телефонами»")

            # ------------------------------------------------------------------
            print("\n[2] lobby")
            PHASE[0] = "lobby"
            tv.keyboard.press("Enter")
            check(screen(tv) == "party", "party screen")
            code = wait(lambda: tv.inner_text(".pt-code").strip() if tv.locator(".pt-code").count() else None)
            check(code and len(code) == 4, "room created, code %s is shown" % code)
            check(T("Пока никого") in tv.inner_text(".pt-players"), "empty lobby says so")
            tv.keyboard.press("Enter")
            check(wait(lambda: T("подключите") in tv.inner_text(".tv-toast")) and pstate(tv)["phase"] == "lobby", "«Начать игру» without players only shows a hint")
            tv.wait_for_timeout(2600)
            tv.locator(".pt-qr").screenshot(path=os.path.join(TMP, "qr.png"))
            dec = subprocess.run(["node", str(GAME / "tests" / "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
            check(dec.stdout.strip().split("&l=")[0] == "%s/?r=%s" % (HUB, code), "the QR on the TV decodes to the join URL", dec.stdout + dec.stderr)
            qr = tv.evaluate("() => { const r = document.querySelector('.pt-qr').getBoundingClientRect(); return [r.width, r.height]; }")
            check(qr[0] >= 360 and qr[1] >= 360, "QR is at least 360 px on the stage (%dx%d)" % (qr[0], qr[1]))

            for p, n in zip(phones[:3], names):
                join(p, code, n)
            check(wait(lambda: tv.locator(".pt-chip").count() == 3), "TV shows 3 players")
            check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones[:3])), "all phones show the lobby view")
            look(tv, "31-party-lobby")
            phones[0].screenshot(path=str(SHOTS / "40-phone-lobby.png"))
            explore(tv, "party lobby")
            tv.keyboard.press("ArrowRight"); tv.keyboard.press("ArrowRight")
            check(focus_text(tv) == T("Раундов: 6"), "Right x2 -> rounds button")
            tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
            check(focus_text(tv) == T("Раундов: 8"), "OK cycles the number of rounds 6 -> 7 -> 8")
            tv.keyboard.press("Enter")
            check(focus_text(tv) == T("Раундов: 6") and pstate(tv)["rounds"] == 6, "... and back to 6")
            tv.keyboard.press("ArrowLeft"); tv.keyboard.press("Enter")
            check(focus_text(tv) == T("Зал: История России") and pstate(tv)["cat"] == ("britain" if EN else "russia"), "OK cycles the hall")
            for _ in range(7):
                tv.keyboard.press("Enter")
            check(focus_text(tv) == T("Зал: Всё вместе"), "the hall cycle wraps around")
            tv.keyboard.press("Escape")
            check(tv.evaluate("() => TV.dialogOpen()") and T("Закрыть комнату?") in tv.inner_text(".tv-dialog-title"), "Back in a lobby with players asks first")
            tv.keyboard.press("Escape")
            check(screen(tv) == "party", "still in the lobby")

            # ------------------------------------------------------------------
            print("\n[3] round 1: perfect / untouched / phone reload mid-round")
            PHASE[0] = "round1"
            tv.keyboard.press("ArrowLeft")
            check(focus_text(tv) == T("Начать игру"), "focus on «Начать игру»")
            tv.keyboard.press("Enter")
            check(wait(lambda: pstate(tv)["phase"] == "ask"), "round 1 started")
            ps = pstate(tv)
            check(ps["round"] == 1 and len(ps["cur"]["ids"]) == 4 and ps["cur"]["ids"] != ps["cur"]["correct"], "4 events, sent shuffled")
            years = tv.evaluate("() => Timeline.party().cur.ids.map(id => Timeline.byId(id).y)")
            check(len(set(years)) == 4, "no two events of one year in a round")
            check(wait(lambda: all(p.locator(".row").count() == 4 for p in phones[:3])), "every phone got the order view with the same 4 events")
            tx = texts_for(tv)
            check(all(rows(p) == [tx[i] for i in ps["cur"]["ids"]] for p in phones[:3]), "phones show exactly the TV's events in the TV's order")
            check(not tv.evaluate("() => /\\d{4}/.test(document.querySelector('.pt-row').innerText)"), "the TV does not show the years while the round is open")
            check(tv.locator(".pt-card").count() == 4 and tv.evaluate("() => Array.prototype.every.call(document.querySelectorAll('.pt-card-year'), e => e.textContent === '')"), "the years are not even in the DOM yet")
            look(tv, "32-party-ask")
            phones[0].screenshot(path=str(SHOTS / "41-phone-order.png"))
            explore(tv, "party ask")
            tv.keyboard.press("Escape")
            check(T("Прервать игру?") in tv.inner_text(".tv-dialog-title") and focus_text(tv) == T("Играть дальше"), "Back during a round asks before abandoning")
            look(tv, "33-party-back-dialog")
            tv.keyboard.press("Escape")

            correct = ps["cur"]["correct"]
            arrange(phones[0], [tx[i] for i in correct])                      # Аня: perfect
            check(wait(lambda: tv.locator(".pt-chip.is-done").count() == 1), "TV marks who has submitted (1)")
            check(T("Ответили: 1 из 3") in tv.inner_text(".pt-actions"), "TV counts the answers")
            phones[1].locator("#view > .btn.primary").tap()                    # Борис: as dealt
            phones[2].locator(".row").nth(1).locator(".mv.up").tap()           # Виктория moves something, then reloads
            phones[2].reload()
            check(wait(lambda: phones[2].locator(".row").count() == 4 and phones[2].locator(".mv.up").count() == 4), "phone reload mid-round: same player, same view, can still answer")
            tv.wait_for_timeout(1500)
            check(pstate(tv)["phase"] == "ask", "the TV does not reveal just because a phone blinked offline while the other two had answered")
            check(wait(lambda: tv.locator(".pt-chip").count() == 3 and tv.locator(".pt-chip.is-off").count() == 0), "TV still shows 3 online players after the reload")
            look(tv, "34-party-ask-2-of-3")
            vik = list(correct); vik[0], vik[1] = vik[1], vik[0]              # two swapped
            arrange(phones[2], [tx[i] for i in vik])
            check(wait(lambda: pstate(tv)["phase"] == "reveal"), "all three answered -> the TV reveals by itself")
            ps = pstate(tv)
            ids = {v["name"]: k for k, v in ps["scores"].items()}
            exp = {P1: 4 + 2, P2: expected_points(ps["answers"][ids[P2]]["v"], correct), P3: 2}
            got = {n: ps["scores"][ids[n]]["score"] for n in names}
            check(got == exp, "scores: perfect 4+2, swapped pair 2, untouched %d" % exp[P2], got)
            tv.wait_for_timeout(700 + 1600 + 4 * 420 + 900)
            order_on_tv = tv.evaluate("""() => Array.prototype.slice.call(document.querySelectorAll('.pt-card')).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(c => c.querySelector('.pt-card-year').textContent)""")
            check(order_on_tv == sorted(order_on_tv, key=lambda s: int(re.match(r"\d+", s).group(0)) * (-1 if T("до") in s else 1)) and len(order_on_tv) == 4, "TV animated the cards into chronological order with years: %s" % order_on_tv)
            check(tv.locator(".pt-card.is-open").count() == 4 and tv.locator(".pt-line").count() == 3, "years are open, the scoreboard has 3 lines")
            check(tv.locator(".pt-line").first.inner_text().split("\n")[1] == P1 and "★ +6" in tv.locator(".pt-line").first.inner_text(), "leader first, with the bonus marked")
            look(tv, "35-party-reveal")
            explore(tv, "party reveal")
            check(wait(lambda: all(p.locator(".result").count() == 1 for p in phones[:3])), "every phone shows its result")
            check(T("Безупречно") in phones[0].inner_text(".result") and phones[0].locator(".row.ok").count() == 4, "perfect phone: all rows marked right")
            check(T("2 из 4") in phones[2].inner_text(".result") and phones[2].locator(".row.no").count() == 2, "phone with a swapped pair: 2 of 4, two rows show their right place")
            check("6" in phones[0].inner_text("#score"), "phone score pill is updated")
            phones[0].screenshot(path=str(SHOTS / "42-phone-reveal-perfect.png"))
            phones[2].screenshot(path=str(SHOTS / "43-phone-reveal-partial.png"))

            # ------------------------------------------------------------------
            # 1.1.0: «Следующий раунд» on the phones too: 2 of 3 move on
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: all(lab(p) == [T("Следующий раунд", "Next round")] for p in phones[:3])), "every phone has «Следующий раунд»")
            check(wait(lambda: T("С телефонов: 0 из 2", "From phones: 0 of 2") in tv.inner_text(".pt-actions")), "TV: «С телефонов: 0 из 2» by the button")
            phones[0].screenshot(path=str(SHOTS / "44b-phone-reveal-next.png"))
            phones[0].locator("#view .nextbox .btn").tap()
            check(wait(lambda: T("С телефонов: 1 из 2", "From phones: 1 of 2") in tv.inner_text(".pt-actions")), "TV: «1 из 2»")
            look(tv, "35b-party-reveal-vote")
            check(pstate(tv)["phase"] == "reveal", "1 of 3 is not enough")

            print("\n[4] round 2: late joiner")
            PHASE[0] = "round2"
            phones[2].locator("#view .nextbox .btn").tap()
            check(wait(lambda: pstate(tv)["phase"] == "ask" and pstate(tv)["round"] == 2), "round 2")
            ps = pstate(tv); tx = texts_for(tv); correct = ps["cur"]["correct"]
            check(wait(lambda: all(p.locator(".row").count() == 4 and p.locator(".mv.up").count() == 4 for p in phones[:3])), "phones got round 2")
            join(phones[3], code, P4)
            check(wait(lambda: phones[3].locator(".row").count() == 4), "a late joiner gets the running round")
            check(wait(lambda: tv.locator(".pt-chip").count() == 4), "TV shows 4 players")
            for p in phones[:4]:
                arrange(p, [tx[i] for i in correct])
            check(wait(lambda: pstate(tv)["phase"] == "reveal"), "reveal after all four answered")
            ps = pstate(tv)
            ids = {v["name"]: k for k, v in ps["scores"].items()}
            check(ps["scores"][ids[P4]]["score"] == 6 and ps["scores"][ids[P1]]["score"] == 12, "late joiner scored 6, leader has 12")
            used1 = list(ps["used"])
            check(len(used1) == 8 and len(set(used1)) == 8, "events are not repeated between rounds")

            # ------------------------------------------------------------------
            print("\n[5] round 3: 5 events, a phone leaves, host reveals early")
            PHASE[0] = "round3"
            phones[1].close()                                                   # Борис is gone (tab closed)
            check(wait(lambda: tv.evaluate("() => Timeline.party() && true") and tv.evaluate("""() => { const n = Object.keys(Timeline.party().scores).length; return n === 4; }""")), "scores keep the player who left")
            tv.wait_for_timeout(1500)
            tv.keyboard.press("Enter")
            check(wait(lambda: pstate(tv)["phase"] == "ask" and pstate(tv)["round"] == 3), "round 3")
            ps = pstate(tv); tx = texts_for(tv); correct = ps["cur"]["correct"]
            check(len(correct) == 5 and tv.locator(".pt-card").count() == 5, "from round 3 there are 5 events")
            check(wait(lambda: tv.locator(".pt-chip.is-off").count() == 1), "TV shows the player who left as offline")
            wait(lambda: phones[0].locator(".row").count() == 5)
            look(tv, "36-party-ask-5-cards")
            arrange(phones[0], [tx[i] for i in correct])
            check(wait(lambda: T("Ответили: 1 из 3") in tv.inner_text(".pt-actions")), "a player who was already gone before the round is not waited for (1 of 3)")
            tv.keyboard.press("Enter")                                          # «Показать ответ»
            check(wait(lambda: pstate(tv)["phase"] == "reveal"), "OK reveals without waiting for the rest")
            check(wait(lambda: T("Нет ответа") in phones[2].inner_text(".result")), "a phone that did not answer is told so and sees the right order")
            ps = pstate(tv)
            check(ps["scores"][ids[P1]]["score"] == 12 + 7, "5 right + bonus = 7")
            tv.wait_for_timeout(700 + 1600 + 5 * 420 + 900)
            check(T("нет ответа") in tv.inner_text(".pt-board"), "the scoreboard marks missing answers")
            look(tv, "37-party-reveal-5-cards")

            # ------------------------------------------------------------------
            print("\n[6] round 4: TV page reloads mid-round; the player who left comes back")
            PHASE[0] = "round4"
            tv.keyboard.press("Enter")
            check(wait(lambda: pstate(tv)["phase"] == "ask" and pstate(tv)["round"] == 4), "round 4")
            before = pstate(tv)
            arrange(phones[3], [texts_for(tv)[i] for i in before["cur"]["correct"]])   # Гриша answers before the crash
            check(wait(lambda: len(pstate(tv)["answers"]) == 1), "one answer in")
            tv.reload()
            tv.wait_for_timeout(700)
            check(screen(tv) == "home" and T("Продолжить игру · раунд 4 из 6") in tv.inner_text('[data-id="party"]'), "after a restart the home tile offers to continue the party")
            look(tv, "38-home-resume")
            tv.keyboard.press("ArrowDown"); tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "party" and pstate(tv) and pstate(tv)["phase"] == "ask" and pstate(tv)["cur"]["vid"] != before["cur"]["vid"]), "the room is resumed straight into the round")
            ps = pstate(tv)
            check(ps["code"] == code and ps["round"] == 4 and ps["cur"]["correct"] == before["cur"]["correct"] and ps["cur"]["vid"] != before["cur"]["vid"], "same room code, same events, the round is dealt again", (ps["code"], code, ps["round"], ps["cur"]["correct"], before["cur"]["correct"], ps["cur"]["vid"], before["cur"]["vid"]))
            check({k: v["score"] for k, v in ps["scores"].items()} == {k: v["score"] for k, v in before["scores"].items()}, "scores survived the TV restart")
            check(ps["answers"] == {}, "answers of the interrupted deal are discarded")
            p1 = ctxs[1].new_page(); watch(p1, "phone:Борис2", noise=("Failed to load resource", "ERR_"))
            phones[1] = p1
            p1.goto("%s/?r=%s" % (HUB, code))
            check(wait(lambda: p1.locator(".row").count() == 5), "the player who left returns as himself (no form) and gets the current round")
            check(wait(lambda: tv.locator(".pt-chip").count() == 4 and tv.locator(".pt-chip.is-off").count() == 0), "TV shows all 4 online again")
            tx = texts_for(tv); correct = ps["cur"]["correct"]
            wait(lambda: all(p.locator(".mv.up").count() == 5 for p in phones))
            for p in phones:
                arrange(p, [tx[i] for i in correct])
            check(wait(lambda: pstate(tv)["phase"] == "reveal"), "reveal after the resumed round")
            ps = pstate(tv)
            check(ps["scores"][ids[P4]]["score"] == 6 + 7 and ps["scores"][ids[P2]]["score"] == before["scores"][ids[P2]]["score"] + 7, "everyone scored the resumed round once")

            # ------------------------------------------------------------------
            print("\n[7] hub goes down and comes back")
            PHASE[0] = "hub-down"
            tv.wait_for_timeout(700 + 1600 + 5 * 420 + 900)      # let the reveal animation finish first
            stop_hub(hub)
            check(wait(lambda: not tv.evaluate("() => document.querySelector('.pt-banner').classList.contains('is-hidden')"), timeout=20), "TV shows a banner when the hub is lost")
            look(tv, "39-party-hub-lost")
            tv.keyboard.press("Enter")                                          # next round while the hub is down: queued
            hub = start_hub()
            check(wait(lambda: tv.evaluate("() => document.querySelector('.pt-banner').classList.contains('is-hidden')"), timeout=25), "the banner goes away when the hub is back")
            check(wait(lambda: pstate(tv)["phase"] == "ask" and pstate(tv)["round"] == 5 and pstate(tv)["code"] == code), "same room, round 5 is on")
            check(wait(lambda: all(p.locator(".row").count() == 5 and p.locator(".mv.up").count() == 5 for p in phones), timeout=20), "phones reconnected and received the queued round")

            # ------------------------------------------------------------------
            print("\n[8] round 5: the timer runs out")
            PHASE[0] = "round5"
            ps = pstate(tv); tx = texts_for(tv); correct = ps["cur"]["correct"]
            arrange(phones[2], [tx[i] for i in correct])
            left = int(tv.inner_text(".pt-timer .tv-num"))
            check(0 < left <= 65, "countdown is running (%d s)" % left)
            tv.wait_for_timeout(max(0, left - 8) * 1000)
            check(tv.evaluate("() => document.querySelector('.pt-timer .tv-num').classList.contains('is-urgent')"), "last seconds: the timer turns urgent")
            tv.screenshot(path=str(SHOTS / "44-party-ask-urgent.png"))
            check(wait(lambda: pstate(tv)["phase"] == "reveal", timeout=20), "time is up -> reveal without any key press")
            ps = pstate(tv)
            check(ps["last"][ids[P3]]["perfect"] is True and ps["last"][ids[P1]].get("none") is True, "who answered scores, who did not gets nothing")

            # ------------------------------------------------------------------
            print("\n[9] round 6 and the final")
            PHASE[0] = "final"
            tv.keyboard.press("Enter")
            check(wait(lambda: pstate(tv)["phase"] == "ask" and pstate(tv)["round"] == 6), "round 6")
            ps = pstate(tv); tx = texts_for(tv); correct = ps["cur"]["correct"]
            wait(lambda: all(p.locator(".mv.up").count() == 5 for p in phones))
            for p in phones:
                arrange(p, [tx[i] for i in correct])
            check(wait(lambda: pstate(tv)["phase"] == "reveal"), "reveal 6")
            check(wait(lambda: focus_text(tv) == T("К итогам")), "after the last round the button says «К итогам»")
            check(len(set(pstate(tv)["used"])) == 4 + 4 + 5 + 5 + 5 + 5, "28 different events over 6 rounds")
            tv.keyboard.press("Enter")
            check(wait(lambda: pstate(tv)["phase"] == "final"), "final")
            ps = pstate(tv)
            rank = sorted(ps["scores"].values(), key=lambda s: (-s["score"], s["ms"]))
            check(tv.inner_text(".pt-pod--1 .pt-pod-name") == rank[0]["name"] and tv.inner_text(".pt-pod--2 .pt-pod-name") == rank[1]["name"] and tv.inner_text(".pt-pod--3 .pt-pod-name") == rank[2]["name"], "podium: %s" % [r["name"] + " " + str(r["score"]) for r in rank])
            check(rank[0]["name"] == P1 and tv.locator(".pt-rest .pt-line").count() == 1, "Аня wins, the 4th player is listed beside the podium")
            tv.wait_for_timeout(900)
            look(tv, "45-party-final")
            explore(tv, "party final")
            win = phones[0]
            check(wait(lambda: T("Победа") in win.inner_text("#view")), "the winner's phone says «Победа!»")
            check(wait(lambda: T("место") in phones[3].inner_text("#view") or T("Победа") in phones[3].inner_text("#view")), "other phones show their place")
            win.screenshot(path=str(SHOTS / "46-phone-final-winner.png"))

            print("\n[10] play again (voted on the phones), then close the room")
            check(wait(lambda: lab(phones[0]) == [T("Сыграть ещё раз", "Play again"), T("Закрыть комнату", "Close the room")]), "final: phones show «Сыграть ещё раз» / «Закрыть комнату»", lab(phones[0]))
            for p in phones:
                if pstate(tv)["phase"] == "lobby":
                    break
                if p.locator("#view .nextbox .btn").count() == 2:
                    p.locator("#view .nextbox .btn").nth(0).tap()
                    time.sleep(0.6)
            check(wait(lambda: pstate(tv)["phase"] == "lobby" and pstate(tv)["round"] == 0), "«Сыграть ещё раз» returns to the lobby of the same room")
            check(all(v["score"] == 0 for v in pstate(tv)["scores"].values()) and tv.locator(".pt-chip").count() == 4 and tv.inner_text(".pt-code") == code, "same code, same 4 players, scores reset")
            check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones)), "phones are back in the lobby view")
            tv.keyboard.press("Escape")
            check(T("Закрыть комнату?") in tv.inner_text(".tv-dialog-title"), "Back asks before closing the room")
            tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
            check(screen(tv) == "home", "the TV is back at the menu")
            check(tv.evaluate("() => TV.store.get('party', null)") is None, "party state is cleared")
            check(wait(lambda: all(p.locator("#join").is_visible() for p in phones)), "phones return to the join screen")
            check(wait(lambda: T("Вся компания") in tv.inner_text('[data-id="party"]')), "home tile no longer offers to continue")

            # ------------------------------------------------------------------
            print("\n[11] hub unreachable at start: cached pack, phone mode unavailable")
            PHASE[0] = "no-hub"
            stop_hub(hub); hub = None
            tv.reload()
            check(wait(lambda: tv.evaluate("() => Timeline.src.loaded")), "Party.pack answered without the hub")
            src = tv.evaluate("() => Timeline.src")
            check(src["source"] == "cache" and src["extra"] == HUB_N, "the last pack is served from the TV's cache", src)
            check(wait(lambda: tv.evaluate("() => Timeline.hub.ok") is False) and T("Недоступно") in tv.inner_text('[data-id="party"]'), "phone mode is shown as unavailable")
            tv.keyboard.press("ArrowDown"); tv.keyboard.press("Enter")
            check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")) and screen(tv) == "home", "OK explains instead of opening a dead lobby")
            tv.keyboard.press("Escape")
            tv.keyboard.press("ArrowUp"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "game" and tv.evaluate("() => { const s = Timeline.debug(); return !!(s && s.cur); }")), "solo play still works with the hub down")
            browser.close()
    finally:
        if hub:
            stop_hub(hub)

    print("")
    if errors:
        print("CONSOLE / PAGE ERRORS:")
        for e in errors:
            print("  ", e)
        sys.exit(1)
    print("ALL PASSED: %d checks, no console errors. Screenshots: %s" % (len(passed), SHOTS))


if __name__ == "__main__":
    main()
