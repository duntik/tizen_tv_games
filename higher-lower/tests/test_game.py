#!/usr/bin/env python3
"""End-to-end test of «Больше-меньше» without the hub. Keyboard only.

    python3 tests/test_game.py [--quick]     (--quick skips the long "clear a whole category" run)

Opens src/index.html from file:// at 1920x1080 and drives it with arrows, Enter and Escape (= Back)."""
import sys
import tempfile
import time
from playwright.sync_api import sync_playwright
from common import *

QUICK = "--quick" in sys.argv
errors, requests = [], []


def go_category(page, title):
    """home -> «Играть» -> the tile with this title -> OK"""
    check(screen(page) == "home", "at home before choosing «%s»" % title)
    fid = lambda: page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')")
    if fid() != "play":                  # back from a round the focus is where it was (e.g. on «Игра дня»)
        for _ in range(6):
            if fid() == "lang":
                break
            key(page, "up")
        key(page, "down")                # the language switch in the header sits above «Играть»
    was = page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')")
    key(page, "Enter", 300)
    check(screen(page) == "cats", "«Играть» opens the theme list", [was, screen(page)])
    ids = page.evaluate("() => TV.focusables().map(e => e.querySelector('.tv-tile-title').textContent)")
    i = ids.index(title)
    for _ in range(i // 3):
        key(page, "down")
    for _ in range(i % 3):
        key(page, "right")
    check(title in focus_text(page), "focus is on «%s»" % title, focus_text(page))
    key(page, "Enter", 500)
    check(screen(page) == "game", "the game starts")


def play(page, n_right, label, seen=None, wrong_at_end=True, collect=None, tidy_each=False):
    """Answer n_right pairs correctly, then (optionally) one wrongly. Returns the rounds."""
    rounds = []
    for i in range(n_right + (1 if wrong_at_end else 0)):
        wait_ready(page)
        if screen(page) != "game":
            break
        r = read_round(page)
        g = gap(r["cat"], r["av"], r["bv"])
        assert r["cat"]["gap"]["min"] <= g <= r["cat"]["gap"]["max"], "%s: unfair pair %s / %s" % (label, r["a"], r["b"])
        if seen is not None:
            assert (r["cat"]["id"], r["b"]) not in seen, "%s: «%s» repeated within one run" % (label, r["b"])
            seen.add((r["cat"]["id"], r["b"]))
            seen.add((r["cat"]["id"], r["a"]))
        if tidy_each:
            bad = page.evaluate(JS_CLIP)
            assert not bad, "%s: layout problem with %s / %s: %s" % (label, r["a"], r["b"], bad[:3])
        rounds.append(r)
        ok = i < n_right
        answer(page, r["right"] if ok else ("lo" if r["right"] == "hi" else "hi"))
        if collect:
            collect(page, i, r, ok, "answered")
        page.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
        verdict = page.evaluate("() => document.querySelector('.hl-verdict').textContent")
        assert (T("Верно") in verdict) == ok, "%s: verdict %r for a %s answer (%s vs %s)" % (label, verdict, "right" if ok else "wrong", r["a"], r["b"])
        if collect:
            collect(page, i, r, ok, "verdict")
    return rounds


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        profile = tempfile.mkdtemp(prefix='hl-tv-')
        ctx, page = tv_app(pw, profile, errors=errors, requests=requests)

        print("== home")
        check(page.evaluate("() => document.querySelector('.tv-stage').getBoundingClientRect().width") == 1920, "stage is 1920 wide")
        check(T("Играть") in focus_text(page), "initial focus is «Играть»")
        page.wait_for_function("() => document.querySelector('[data-id=party] .tv-tile-sub').textContent.indexOf(%s) === 0" % json.dumps(T('Недоступно', 'Unavailable')), timeout=6000)
        check(page.evaluate("() => document.querySelector('[data-id=party]').classList.contains('is-off')"), "phone mode shown as unavailable when the hub is absent")
        n = explore(page, "home")
        check(n == 6, "home has 6 focusables (with the language switch)", n)
        check(page.evaluate("() => TV.lang") == LANG and page.evaluate("() => document.documentElement.lang") == LANG, "TV language is " + LANG)
        check(T("Язык: Русский", "Language: English") in t(page, '[data-id="lang"]'), "home has the language switch")
        tidy(page, "home")
        shot(page, "01-home")

        print("== hub absent: phone tile explains itself")
        key(page, "down"); key(page, "down")
        check(T("С телефонами") in focus_text(page), "focus on «С телефонами»")
        key(page, "Enter", 300)
        check(page.evaluate("() => TV.dialogOpen()") and T("Нет связи") in t(page, ".tv-dialog-title"), "OK on the unavailable tile opens an explanation, not the mode")
        explore(page, "hub dialog")
        tidy(page, "hub dialog")
        shot(page, "02-home-hub-unavailable")
        key(page, "Escape", 300)
        check(not page.evaluate("() => TV.dialogOpen()") and screen(page) == "home", "Back closes the explanation")
        key(page, "up"); key(page, "up")

        print("== exit dialog")
        key(page, "Escape", 300)
        check(page.evaluate("() => TV.dialogOpen()"), "Back at home asks before exiting")
        key(page, "Escape", 300)
        check(not page.evaluate("() => TV.dialogOpen()"), "Back closes the exit dialog")

        print("== how to play")
        key(page, "down"); key(page, "down"); key(page, "down")
        check(T("Как играть") in focus_text(page), "focus on «Как играть»", focus_text(page))
        key(page, "Enter", 400)
        check(screen(page) == "howto", "how-to opens")
        explore(page, "howto"); tidy(page, "howto"); shot(page, "03-howto")
        key(page, "Enter", 300)
        check(screen(page) == "home" and T("Как играть") in focus_text(page), "OK on «Понятно» returns home with focus restored")

        print("== settings")
        key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "settings", "settings open")
        explore(page, "settings"); tidy(page, "settings"); shot(page, "04-settings")
        check(T("встроенный набор") in t(page, ".hl-set-side"), "settings say the bundled facts are in use")
        check(T("не отвечает") in t(page, ".hl-set-side"), "settings show the hub as not answering")
        key(page, "Enter", 200)
        check(T("выключен") in focus_text(page) and page.evaluate("() => TV.sound()") is False, "OK toggles the sound off")
        key(page, "Enter", 200)
        check(T("включён") in focus_text(page), "and on again")
        for _ in range(4):          # Звук, Новогодний режим, Снег, Проверить сервер, Сбросить рекорды
            key(page, "down")
        key(page, "Enter", 300)
        check(page.evaluate("() => TV.dialogOpen()"), "reset asks first")
        shot(page, "05-settings-reset-dialog")
        key(page, "Escape", 200); key(page, "Escape", 300)
        check(screen(page) == "home", "Back leaves settings")
        key(page, "up"); key(page, "up"); key(page, "up")

        print("== themes")
        key(page, "Enter", 400)
        n = explore(page, "themes")
        check(n == 1 + len(DATA["categories"]), "one tile per theme plus «Всё подряд»", n)
        tidy(page, "themes"); shot(page, "06-themes")
        key(page, "Escape", 300)

        print("== endless run in one theme: 12 right, then a miss")
        go_category(page, T("Высота гор"))
        wait_ready(page)
        tidy(page, "game"); explore(page, "game question")
        shot(page, "07-game-question")
        r0 = read_round(page)
        check(r0["picks"] == 2 and T("Выше") in focus_text(page), "two answers, «Выше» focused; ▲ ▼ choose")
        key(page, "down")
        check(T("Ниже") in focus_text(page), "▼ moves to «Ниже»")
        shot(page, "08-game-lower-focused")
        key(page, "up")
        seen = set()

        def snap(pg, i, r, ok, phase):
            if i == 0 and phase == "answered":
                pg.wait_for_timeout(300); pg.screenshot(path=str(SHOTS / "09-game-counting.png"))
            if i == 0 and phase == "verdict":
                shot(pg, "10-game-right")
                pg.wait_for_timeout(1050); pg.screenshot(path=str(SHOTS / "11-game-slide.png"))
            if not ok and phase == "verdict":
                shot(pg, "12-game-miss")
        rounds = play(page, 12, "mountains", seen, collect=snap, tidy_each=True)
        check(len(rounds) == 13, "13 pairs were asked")
        early = [gap(r["cat"], r["av"], r["bv"]) for r in rounds[:3]]
        late = [gap(r["cat"], r["av"], r["bv"]) for r in rounds[7:13]]
        check(sum(early) / 3 > sum(late) / len(late), "difficulty ramps: later pairs are closer (%.2f -> %.2f)" % (sum(early) / 3, sum(late) / len(late)))
        chained = sum(1 for i in range(1, len(rounds)) if rounds[i]["a"] == rounds[i - 1]["b"])
        check(chained >= 10, "the right card becomes the next left card (%d of 12)" % chained)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        check("12" == t(page, ".tv-result-score").strip(), "result shows the streak 12")
        check(T("Новый рекорд") in t(page, ".hl-res"), "it is a new record")
        last = rounds[-1]
        check(last["a"] in t(page, ".hl-res-miss") and last["b"] in t(page, ".hl-res-miss"), "result names the pair that ended the run")
        explore(page, "result"); tidy(page, "result"); shot(page, "13-result-record")
        check(page.evaluate("() => TV.store.get('rec', {}).mountains") == 12, "record stored per theme")

        print("== again: immediate miss, record stays")
        key(page, "Enter", 500)
        check(screen(page) == "game", "«Ещё раз» restarts in the same theme")
        check("12" in t(page, ".tv-header-right"), "the record chip shows 12")
        play(page, 0, "mountains-2")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        check(t(page, ".tv-result-score").strip() == "0" and T("Серия оборвалась") in t(page, ".hl-res"), "a first-pair miss gives 0 and no record")
        shot(page, "14-result-zero")
        check(page.evaluate("() => TV.store.get('rec', {}).mountains") == 12, "record unchanged")
        key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "cats", "«Другая тема» returns to the themes")
        check("12" in page.evaluate("() => document.querySelector('[data-id=cat-mountains] .hl-cat-rec').textContent"), "the theme tile shows its record")
        shot(page, "15-themes-with-record")
        key(page, "Escape", 300)
        check("12" in t(page, ".tv-header-right"), "home shows the best streak")

        print("== records survive an app restart")
        page.close(); time.sleep(1)         # page first: Chromium then writes localStorage to disk at once
        ctx.close()                         # a real app restart: new browser process, same profile on disk
        ctx, page = tv_app(pw, profile, errors=errors, requests=requests)
        check("12" in t(page, ".tv-header-right"), "best streak still 12 after an app restart", [t(page, ".tv-header-right"), page.evaluate("() => JSON.stringify(TV.store.get('rec', null))")])
        check(page.evaluate("() => TV.store.get('stats', {}).games") == 2, "statistics persisted (2 games)")

        print("== Back / abandon flows")
        go_category(page, T("Длина рек"))
        wait_ready(page)
        key(page, "Escape", 300)
        check(page.evaluate("() => TV.dialogOpen()") and T("Закончить игру") in t(page, ".tv-dialog-title"), "Back in a running game asks first")
        shot(page, "16-game-abandon-dialog")
        explore(page, "abandon dialog")
        key(page, "Enter", 300)
        check(screen(page) == "game" and not page.evaluate("() => TV.dialogOpen()"), "«Продолжить» keeps playing")
        check(page.evaluate("() => TV.focused() && TV.focused().classList.contains('hl-pick')"), "focus is back on an answer")
        key(page, "Escape", 300); key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "cats", "abandoning with an empty streak returns to the themes")
        key(page, "Enter", 500)      # focus was restored on the same tile
        check(screen(page) == "game" and T("Длина рек") in t(page, ".tv-header"), "theme tile focus was restored")
        play(page, 2, "rivers", wrong_at_end=False)
        wait_ready(page)
        r = read_round(page)
        answer(page, r["right"])
        key(page, "Escape", 200)     # Back in the middle of the reveal animation
        check(page.evaluate("() => TV.dialogOpen()"), "Back works mid-reveal")
        key(page, "right"); key(page, "Enter", 500)
        check(screen(page) == "result" and t(page, ".tv-result-score").strip() == "3", "abandoning with a streak ends the run and shows the result (3)", t(page, ".hl-res"))
        check(page.evaluate("() => TV.store.get('rec', {}).rivers") == 3, "the abandoned streak counts as the record")
        key(page, "Escape", 300)
        check(screen(page) == "cats", "Back from the result goes to the themes, not into the finished game")
        key(page, "Escape", 300)

        print("== «Всё подряд»: themes rotate, nothing repeats")
        go_category(page, T("Всё подряд"))
        seen = set()
        rounds = play(page, 10, "mix", seen, wrong_at_end=True, tidy_each=True)
        cats = [r["cat"]["id"] for r in rounds]
        check(len(set(cats)) >= 3, "at least 3 themes in 11 pairs (%s)" % len(set(cats)))
        check(all(cats[i] == cats[i + 1] for i in (0, 1, 3, 4)), "a theme stays for three pairs")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        check(page.evaluate("() => TV.store.get('rec', {}).all") == 10, "record for «Всё подряд» stored separately")
        key(page, "right"); key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "home", "«В меню» goes home")

        print("== game of the day")
        key(page, "down"); key(page, "Enter", 500)
        check(screen(page) == "game" and T("Игра дня") in t(page, ".tv-header"), "daily game starts")
        wait_ready(page); tidy(page, "daily"); shot(page, "17-daily-question")
        daily_pairs = []
        for i in range(10):
            wait_ready(page)
            r = read_round(page)
            daily_pairs.append((r["cat"]["id"], r["a"], r["b"]))
            check_txt = T("пара %d из 10") % (i + 1)
            assert check_txt in r["eyebrow"].lower(), r["eyebrow"]
            ok = i not in (2, 6, 9)
            answer(page, r["right"] if ok else ("lo" if r["right"] == "hi" else "hi"))
            page.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
            if i == 6:
                shot(page, "18-daily-miss-continues")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        check(t(page, ".tv-result-score").replace("\n", " ").strip().startswith("7"), "a miss does not end the daily game: 7 of 10", t(page, ".tv-result-score"))
        check(page.evaluate("() => document.querySelectorAll('.hl-res-steps .is-bad').length") == 3, "three misses marked in the result")
        explore(page, "daily result"); tidy(page, "daily result"); shot(page, "19-daily-result")
        check(page.evaluate("() => TV.store.get('daily', {}).score") == 7, "daily score stored")
        key(page, "right"); key(page, "Enter", 400)
        check(T("Сегодня сыграно: 7 из 10") in t(page, "[data-id=daily]"), "home tile shows today's result")
        shot(page, "20-home-after-daily")

        print("== daily replay does not overwrite; daily is deterministic")
        key(page, "Enter", 500)
        again = []
        for i in range(10):
            wait_ready(page)
            r = read_round(page)
            again.append((r["cat"]["id"], r["a"], r["b"]))
            answer(page, r["right"])
            page.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
        check(again == daily_pairs, "the same 10 pairs on a replay")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        check(T("Повторная попытка") in t(page, ".hl-res") and page.evaluate("() => TV.store.get('daily', {}).score") == 7, "replay shows 10 but the first result (7) stays on record")
        shot(page, "21-daily-replay")
        ctx2, page2 = new_page(browser)
        key(page2, "down"); key(page2, "Enter", 500)
        other = []
        for i in range(3):
            wait_ready(page2)
            r = read_round(page2)
            other.append((r["cat"]["id"], r["a"], r["b"]))
            answer(page2, r["right"])
            page2.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
        check(other == daily_pairs[:3], "a different (fresh) TV gets the same daily pairs")
        d0 = page2.evaluate("() => HL.plan(HL.localizeSet(HL_BUNDLED).categories, TV.rng('hl-daily-' + TV.dayNumber()), 10).map(r => r.b.name)")
        d1 = page2.evaluate("() => HL.plan(HL.localizeSet(HL_BUNDLED).categories, TV.rng('hl-daily-' + (TV.dayNumber() + 1)), 10).map(r => r.b.name)")
        check(d0 == [p[2] for p in daily_pairs] and d0 != d1, "the plan comes from TV.dayNumber(); tomorrow's is different")
        key(page2, "Escape", 300); key(page2, "right"); key(page2, "Enter", 400)
        check(screen(page2) == "home" and page2.evaluate("() => TV.store.get('daily', null)") is None, "abandoning the daily game records nothing")
        ctx2.close()
        key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "home", "back home")

        print("== long names fit (films)")
        key(page, "up"); key(page, "up")
        go_category(page, T("Кино: год выхода"))
        rounds = play(page, 14, "films", set(), wrong_at_end=True, tidy_each=True)
        longest = max(len(r["b"]) for r in rounds)
        check(True, "15 film pairs laid out without overflow (longest title %d characters)" % longest)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        key(page, "Escape", 300); key(page, "Escape", 300)

        if not QUICK:
            print("== a whole theme can be cleared (buildings)")
            go_category(page, T("Высота сооружений"))
            seen = set()
            rounds = play(page, 60, "buildings", seen, wrong_at_end=False)
            page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
            check(len(rounds) >= 40 and T("Тема пройдена целиком") in t(page, ".hl-res") or T("Новый рекорд") in t(page, ".hl-res"), "after %d right answers the theme runs out and the game ends gracefully" % len(rounds))
            check(t(page, ".tv-result-score").strip() == str(len(rounds)), "the score equals the number of pairs")
            check(T("закончились") in t(page, ".hl-res-miss"), "the result explains that the facts ran out")
            shot(page, "22-result-theme-cleared")
            key(page, "Escape", 300); key(page, "Escape", 300)

        print("== reset records")
        key(page, "down"); key(page, "down"); key(page, "down"); key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "settings", "settings again")
        for _ in range(4):
            key(page, "down")
        key(page, "Enter", 300); key(page, "right"); key(page, "Enter", 500)
        check(page.evaluate("() => TV.store.get('rec', null)") is None and page.evaluate("() => TV.store.get('daily', null)") is None, "«Сбросить» clears records and the daily result")
        key(page, "Escape", 300)
        check("0" in t(page, ".tv-header-right"), "home shows 0 again")

        print("== scaled window")
        page.set_viewport_size({"width": 1280, "height": 720}); page.wait_for_timeout(300)
        check(abs(page.evaluate("() => document.querySelector('.tv-stage').getBoundingClientRect().width") - 1280) < 1, "the stage scales to a 1280x720 window")
        shot(page, "23-scaled-1280x720")

        print("== console and network")
        check(not errors, "no console errors or page errors", errors[:3])
        outside = [u for u in requests if not u.startswith("file://") and not u.startswith(DEAD_HUB)]
        check(not outside, "no network requests except the hub probe", outside[:3])
        hubreq = sorted(set(u.replace(DEAD_HUB, "") for u in requests if u.startswith(DEAD_HUB)))
        check(set(hubreq) <= {"/health", "/packs/hl_facts.json"}, "the only hub requests are /health and the pack", hubreq)
        ctx.close()
        lang_switch(pw)
        browser.close()
    print("\nALL %d CHECKS PASSED" % len(passed))


def lang_switch(pw):
    """BRIEF3: English on first launch, the switch on home and in settings, remembered across app restarts."""
    print("== language: default, switch, persistence (no ?lang in the address)")
    profile = tempfile.mkdtemp(prefix='hl-lang-')

    def start():
        c = pw.chromium.launch_persistent_context(profile, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        p = c.pages[0] if c.pages else c.new_page()
        p.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
        p.goto(BASE_URL)
        p.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        p.wait_for_timeout(300)
        return c, p

    def fid(p):
        return p.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')")

    def reach(p, want, moves):
        """press the arrows in `moves` one by one until the element with data-id `want` has the focus"""
        for m in moves:
            if fid(p) == want:
                return True
            p.keyboard.press(ARROWS[m]); p.wait_for_timeout(70)
        return fid(p) == want

    def focus_lang(p):
        return reach(p, "lang", ["up"] * 6 + ["right"] * 3)
    c, p = start()
    check(p.evaluate("() => TV.lang") == "en" and "Play" in t(p, '[data-id="play"]'), "first launch: English")
    check(focus_lang(p) and "Language: English" in focus_text(p), "home: arrows reach «Language: English»")
    p.keyboard.press("Enter")
    p.wait_for_function("() => window.TV && TV.lang === 'ru' && TV.current() && TV.current().name === 'home'", timeout=8000)
    p.wait_for_timeout(300)
    check(p.evaluate("() => localStorage.getItem('tv.lang')") == "ru" and "Играть" in t(p, '[data-id="play"]'), "after the switch: Russian, tv.lang = ru")
    c.close()
    c, p = start()
    check(p.evaluate("() => TV.lang") == "ru" and "Язык: Русский" in t(p, '[data-id="lang"]'), "Russian survives an app restart")
    check(reach(p, "settings", ["down"] * 6 + ["right"] * 2), "home: arrows reach «Настройки»")
    p.keyboard.press("Enter"); p.wait_for_timeout(400)
    check(screen(p) == "settings" and "Язык: Русский" in t(p, '[data-id="lang"]'), "settings have the language switch")
    p.keyboard.press("ArrowUp"); p.wait_for_timeout(80)
    check(focus_text(p) and "Язык" in focus_text(p), "settings: ▲ from «Звук» reaches the language switch")
    p.keyboard.press("Enter")
    p.wait_for_function("() => window.TV && TV.lang === 'en' && TV.current()", timeout=8000)
    check(p.evaluate("() => localStorage.getItem('tv.lang')") == "en", "switching back from settings stores en")
    c.close()
    c, p = start()
    check(p.evaluate("() => TV.lang") == "en", "English survives an app restart")
    c.close()


if __name__ == "__main__":
    main()
