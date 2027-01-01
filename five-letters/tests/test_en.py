#!/usr/bin/env python3
"""English mode of «5 букв» / Five Letters, and switching languages. Keyboard only.

    python3 tests/test_en.py        # writes shots/en-*.png

A fresh browser context has no 'tv.lang' in localStorage, so the page starts in English (kit 1.3).
The Russian suites (test_game / test_hints / test_xmas) run the same page with '?lang=ru'.
"""
import datetime
import random
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T  # noqa: E402  (explore(), check() and the shared counters)
from helpers import ROOT, URL_EN, focus_id, goto_key, screen, shot, type_word  # noqa: E402

check = T.check
errors, requests = T.errors, T.requests
FEB = datetime.datetime(2027, 2, 10, 18, 0, 0)       # outside the festive season
DEC = datetime.datetime(2026, 12, 24, 18, 0, 0)


def new_page(browser, when, url=URL_EN, ctx=None):
    ctx = ctx or browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.clock.set_fixed_time(when)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.goto(url)
    wait_home(page)
    return ctx, page


def wait_home(page):
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(500)


def store(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem('tv.five-letters.' + k))", key)


def text(page):
    return page.evaluate("() => TV.current().root.textContent")


def cyrillic(page):
    """visible Cyrillic on the current screen (kit footer included) — must be none in English"""
    return page.evaluate("() => (document.querySelector('.tv-stage').innerText.match(/[А-Яа-яЁё]+/g) || []).slice(0, 5)")


def layout_problems(page):
    """text under 28 px, text cut by its box, boxes outside the 1920x1080 stage"""
    return page.evaluate("""() => {
      const bad = [];
      const scope = document.querySelector('.tv-dialog') && TV.dialogOpen() ? document.body : TV.current().root;
      scope.querySelectorAll('*').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.opacity === '0') return;
        if (el.closest('.fl-snow')) return;
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(cs.fontSize) < 28) bad.push('small:' + el.className + ':' + el.textContent.trim().slice(0, 24));
        if (own && el.scrollWidth > el.clientWidth + 2 && (cs.whiteSpace === 'nowrap' || cs.overflow === 'hidden'))
          bad.push('cut:' + el.className + ':' + el.textContent.trim().slice(0, 24));
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push('out:' + el.className);
      });
      return bad;
    }""")


def check_layout(page, label):
    bad = layout_problems(page)
    check(not bad, "%s: layout ok (28 px+, nothing cut or outside) %s" % (label, bad[:3]))
    cy = cyrillic(page)
    check(not cy, "%s: no Russian text in English mode %s" % (label, cy))


def home_open(page, tile):
    routes = {"daily": [], "free": ["ArrowDown"], "modes": ["ArrowDown", "ArrowRight"], "stats": ["ArrowDown", "ArrowDown"],
              "how": ["ArrowDown", "ArrowDown", "ArrowRight"], "settings": ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight"]}
    check(screen(page) == "home", "at home before opening " + tile)
    page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"daily\"]'))")
    for k in routes[tile]:
        page.keyboard.press(k)
    check(focus_id(page) == tile, "home: %s tile focused" % tile)
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)


def board(page):
    return T.board(page)


def wrong_words(page, target, n):
    words = page.evaluate("() => FiveLetters.answers.slice()")
    rnd = random.Random(11)
    rnd.shuffle(words)
    return [w for w in words if w != target and len(set(w) & set(target)) <= 2][:n]


def main():
    subprocess.check_call([sys.executable, str(T.KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        print("== English data")
        ctx, page = new_page(browser, FEB)
        info = page.evaluate("""() => ({lang: TV.lang, html: document.documentElement.lang, fl: FiveLetters.lang,
            n: FiveLetters.answers.length, x: FiveLetters.xmas.length, kb: FiveLetters.keyboard,
            allValid: FiveLetters.answers.every(FiveLetters.isValid), latin: FiveLetters.answers.every(w => /^[a-z]{5}$/.test(w)),
            uniq: new Set(FiveLetters.answers).size === FiveLetters.answers.length,
            hints: FiveLetters.answers.every(w => { const d = FiveLetters.hintData(w, 'free'); return d && d.cat && d.assoc.length >= 2; }),
            xhints: FiveLetters.xmas.every(w => { const d = FiveLetters.hintData(w, 'xmas'); return d && d.cat && d.assoc.length >= 2; }),
            stored: localStorage.getItem('tv.lang')})""")
        check(info["lang"] == "en" and info["html"] == "en" and info["fl"] == "en", "first launch is English (TV.lang, <html lang>, game)")
        check(info["stored"] is None, "nothing stored until the player chooses")
        check(info["n"] >= 1500 and info["latin"] and info["uniq"], "English answers: %d, a-z, unique" % info["n"])
        check(info["x"] >= 50, "English festive words: %d" % info["x"])
        check(info["allValid"], "every English answer is a valid guess")
        check(info["hints"] and info["xhints"], "every English answer and festive word has a category and 2-3 associations")
        check(info["kb"] == ["qwertyuiop", "asdfghjkl", "zxcvbnm"], "QWERTY keyboard in English")
        check(page.evaluate("() => FiveLetters.isValid('crane') && FiveLetters.isValid('books') && !FiveLetters.isValid('xqzvw') && !FiveLetters.isValid('пятак')"),
              "valid-guess list: words and plurals yes, junk and Russian no")
        check(page.evaluate("() => ['bitch', 'whore', 'penis'].every(w => !FiveLetters.isValid(w))"), "rude words are not accepted")

        print("== home, how to play, settings, stats in English")
        check("Word of the day" in text(page) and "Language: English" in text(page), "home is in English with the language button")
        check(page.evaluate("() => document.querySelector('.fl-logo').textContent") == "words", "logo tiles spell WORDS")
        check(not page.evaluate("() => !!TV.current().root.querySelector('[data-id=\"xmas\"]')"), "no festive tile in February")
        shot(page, "en-01-home")
        check_layout(page, "home")
        T.explore(page, "home (en)")
        home_open(page, "how")
        check("Six tries for one word" in text(page) and "heart" in text(page), "how to play in English with an English example")
        check(page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-how-demo > .fl-rowline .fl-tile'), t => t.textContent + t.className.match(/s-(.)/)[1]).join(' ')")
              == "hc oa ua sa ep", "example: HOUSE against HEART is marked c a a a p")
        shot(page, "en-02-how")
        check_layout(page, "how")
        T.explore(page, "how (en)")
        page.keyboard.press("Escape")
        home_open(page, "settings")
        rows = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-set-list .tv-btn'), b => b.getAttribute('data-id') + '=' + b.innerText.replace(/\\n/g, ' '))")
        check(len(rows) == 9 and rows[-1].startswith("lang=Language") and "English" in rows[-1], "settings: 9 rows, the last is Language: English %s" % rows[-1])
        shot(page, "en-03-settings")
        check_layout(page, "settings")
        T.explore(page, "settings (en)")
        geo = page.evaluate("""() => { const l = TV.current().root.querySelectorAll('.fl-set-list .tv-btn');
            return [l[l.length - 1].getBoundingClientRect().bottom, TV.current().root.querySelector('.tv-hints').getBoundingClientRect().top]; }""")
        check(geo[0] < geo[1] - 8, "settings rows end above the key hints %s" % geo)
        page.keyboard.press("Escape")
        home_open(page, "stats")
        check("Word of the day" in text(page) and "played" in text(page), "statistics in English")
        shot(page, "en-04-stats-empty")
        check_layout(page, "stats")
        page.keyboard.press("Escape")

        print("== daily word, English")
        day_word = page.evaluate("() => FiveLetters.dailyWord(TV.dayNumber())")
        ctx2, page2 = new_page(browser, FEB)
        check(page2.evaluate("() => FiveLetters.dailyWord(TV.dayNumber())") == day_word, "daily word is the same in a second fresh context (%s)" % day_word)
        ru_word = page2.evaluate("() => { localStorage.setItem('tv.lang', 'ru'); return null; }")
        page2.reload(); wait_home(page2)
        ru_word = page2.evaluate("() => FiveLetters.dailyWord(TV.dayNumber())")
        check(page2.evaluate("() => TV.lang") == "ru" and ru_word != day_word and not ru_word.isascii(), "the Russian daily word is a different, Russian word (%s)" % ru_word)
        ctx2.close()
        days = page.evaluate("() => { const a = []; for (let d = 0; d < 40; d++) a.push(FiveLetters.dailyWord(d)); return a; }")
        check(len(set(days)) == 40, "40 different English daily words in a row")

        home_open(page, "daily")
        check(screen(page) == "game", "daily game opens")
        check(page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-kbrow'), r => r.children.length).join(',')") == "10,9,7,3",
              "on-screen keyboard: 10 / 9 / 7 letters + 3 action keys")
        check(focus_id(page) == "k-g", "keyboard starts on G (centre)")
        kw = page.evaluate("() => { const r = document.querySelector('.fl-kbrow').getBoundingClientRect(); const a = document.querySelectorAll('.fl-kbrow')[3].getBoundingClientRect(); return [Math.round(r.width), Math.round(a.width)]; }")
        check(abs(kw[0] - kw[1]) <= 2, "QWERTY top row is as wide as the action row %s" % kw)
        shot(page, "en-05-game-empty")
        check_layout(page, "game")
        T.explore(page, "game (en)")
        page.evaluate("() => TV.focus(document.querySelector('[data-id=\"k-g\"]'))")
        type_word(page, "xqzvw")
        page.wait_for_timeout(200)
        check(page.evaluate("() => document.querySelector('.fl-msg').textContent") == "Not in the word list", "unknown word is refused in English")
        shot(page, "en-06-game-invalid")
        for _ in range(5):
            page.keyboard.press("Escape")
        wr = wrong_words(page, day_word, 2)
        type_word(page, wr[0])
        page.wait_for_timeout(1300)
        check(board(page)[0].replace(" ", "")[0::2] == wr[0], "first try is on the board (%s)" % wr[0])
        check(page.evaluate("() => document.querySelector('.fl-status .tv-eyebrow').textContent") == "Try 2 of 6", "eyebrow: Try 2 of 6")
        # one hint: the category, in English
        page.keyboard.press("y") if False else None
        goto_key(page, "k-hint"); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.dialogOpen()"), "hint asks first")
        dlg = page.evaluate("() => document.querySelector('.tv-dialog').innerText")
        check("Hint 1 of 3" in dlg and "points" in dlg, "hint dialog in English")
        shot(page, "en-07-hint-dialog")
        check_layout(page, "hint dialog")
        page.keyboard.press("Enter")
        page.wait_for_timeout(300)
        cat = page.evaluate("() => document.querySelector('.fl-hint-value').textContent")
        cats = page.evaluate("() => Object.values(FIVE_EN.cats)")
        check(cat in cats, "the category hint is an English category (%s)" % cat)
        goto_key(page, "k-hint"); page.keyboard.press("Enter"); page.keyboard.press("Enter"); page.wait_for_timeout(200)
        goto_key(page, "k-hint"); page.keyboard.press("Enter"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
        hs = store(page, "daily-en")["hints"]
        check([h["t"] for h in hs] == ["cat", "assoc", "letter"], "three hints saved under the English daily game")
        check(hs[2]["v"] in day_word and hs[2]["v"].isascii(), "letter hint is a Latin letter of the word")
        shot(page, "en-08-game-hints")
        check_layout(page, "game with hints")
        type_word(page, day_word)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000); page.wait_for_timeout(400)
        check(screen(page) == "result", "win → result")
        res = text(page)
        check("Solved" in res and "on the 2nd try" in res and "points" in res, "result in English: solved on the 2nd try, points")
        check(page.evaluate("() => TV.current().root.querySelector('.fl-score-num b').textContent") == "50", "score 500 − 450 for hints = 50")
        shot(page, "en-09-result-daily")
        check_layout(page, "result")
        T.explore(page, "result (en)")
        st = store(page, "stats-en")["daily"]
        check(st["wins"] == 1 and st["dist"][1] == 1, "English statistics are stored separately (stats-en)")
        check(store(page, "stats") is None and store(page, "daily") is None, "the Russian games and statistics are untouched")
        page.keyboard.press("Escape")
        check("New word in" in text(page), "home: daily done, countdown in English")

        print("== free play: a loss and give up")
        home_open(page, "free")
        target = page.evaluate("() => JSON.parse(localStorage.getItem('tv.five-letters.free-en')).answer")
        for w in wrong_words(page, target, 6):
            type_word(page, w)
            page.wait_for_timeout(1100)
        page.wait_for_timeout(1600)
        check(screen(page) == "result", "six misses → result")
        check("The word was:" in text(page) and "Out of tries" in text(page), "loss screen in English")
        shot(page, "en-10-result-lost")
        check_layout(page, "loss")
        page.keyboard.press("Enter")             # Another word
        page.wait_for_timeout(400)
        type_word(page, wrong_words(page, "zzzzz", 1)[0])
        page.wait_for_timeout(1300)
        page.keyboard.press("Escape")
        dlg = page.evaluate("() => document.querySelector('.tv-dialog').innerText")
        check("Leave the game?" in dlg and "Give up" in dlg, "leave dialog in English")
        shot(page, "en-11-leave-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        page.wait_for_timeout(500)
        check(screen(page) == "result" and "Not solved" in text(page), "give up → Not solved")
        page.keyboard.press("Escape")
        home_open(page, "stats")
        page.keyboard.press("ArrowDown")
        check(page.evaluate("() => TV.current().root.querySelector('.fl-stat-value').textContent") == "2", "stats: free tab shows 2 games")
        shot(page, "en-12-stats")
        check_layout(page, "stats with data")
        page.keyboard.press("Escape")

        print("== switch to Russian on the home screen, then back in settings")
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"tv-lang\"]'))")
        check(focus_id(page) == "tv-lang", "language button is focusable")
        page.keyboard.press("ArrowRight")
        check(focus_id(page) in ("daily", "free", "modes", "stats", "how"), "Right from the language button goes to the tiles (%s)" % focus_id(page))
        page.keyboard.press("ArrowLeft")
        check(focus_id(page) == "tv-lang", "Left from the tiles returns to it")
        with page.expect_navigation():
            page.keyboard.press("Enter")
        wait_home(page)
        check(page.evaluate("() => [TV.lang, localStorage.getItem('tv.lang'), document.documentElement.lang].join()") == "ru,ru,ru",
              "OK switches to Russian and stores it")
        check("Слово дня" in text(page) and "Язык: Русский" in text(page), "home redrawn in Russian")
        check(page.evaluate("() => FiveLetters.keyboard[0]") == "йцукенгшщзхъ", "Russian keyboard after the switch")
        shot(page, "en-13-home-after-switch-ru")
        page.reload(); wait_home(page)
        check(page.evaluate("() => TV.lang") == "ru", "Russian is remembered after a reload")
        ctx3 = page.context
        page.close()
        _, page = new_page(browser, FEB, ctx=ctx3)
        check(page.evaluate("() => TV.lang") == "ru", "…and after the app is opened again")
        check(store(page, "stats-en")["daily"]["wins"] == 1, "English statistics survive the switch")
        home_open(page, "settings")
        page.keyboard.press("ArrowUp")
        check(focus_id(page) == "lang", "settings: Up from the first row reaches «Язык»")
        check(page.evaluate("() => TV.focused().innerText").replace("\n", " ").startswith("Язык"), "settings row reads «Язык: Русский»")
        with page.expect_navigation():
            page.keyboard.press("Enter")
        wait_home(page)
        check(page.evaluate("() => [TV.lang, localStorage.getItem('tv.lang')].join()") == "en,en", "settings switch back to English")
        check("Word of the day" in text(page), "home in English again")
        page.context.close()

        print("== ?lang=ru in the address (test hook) and switching from there")
        ctx4, page = new_page(browser, FEB, url=URL_EN + "?lang=ru")
        check(page.evaluate("() => TV.lang") == "ru" and page.evaluate("() => localStorage.getItem('tv.lang')") is None,
              "?lang=ru opens Russian without storing anything")
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"tv-lang\"]'))")
        with page.expect_navigation():
            page.keyboard.press("Enter")
        wait_home(page)
        check(page.evaluate("() => TV.lang") == "en" and "lang=en" in page.url, "switching rewrites ?lang= so the reload stays in English")
        ctx4.close()

        print("== festive mode in English")
        ctx5, page = new_page(browser, DEC)
        check(page.evaluate("() => !!TV.current().root.querySelector('[data-id=\"xmas\"]')"), "festive tile in December")
        sub = page.evaluate("() => TV.current().root.querySelector('[data-id=\"xmas\"] .tv-tile-sub').textContent")
        check(sub == "A festive surprise", "festive tile gives no examples (%s)" % sub)
        shot(page, "en-20-home-festive")
        check_layout(page, "festive home")
        T.explore(page, "festive home (en)")
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"xmas\"]'))")
        page.keyboard.press("Enter")
        page.wait_for_timeout(300)
        xw = store(page, "xmas-en")["answer"]
        check(xw in page.evaluate("() => FiveLetters.xmas"), "a festive English word is chosen (%s)" % xw)
        goto_key(page, "k-hint"); page.keyboard.press("Enter"); page.keyboard.press("Enter"); page.wait_for_timeout(300)
        xc = page.evaluate("() => document.querySelector('.fl-hint-value').textContent")
        check(xc in page.evaluate("() => Object.values(FIVE_EN.xcats)"), "festive category hint (%s)" % xc)
        shot(page, "en-21-game-festive")
        check_layout(page, "festive game")
        type_word(page, xw)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000); page.wait_for_timeout(400)
        note = page.evaluate("() => (TV.current().root.querySelector('.fl-xmas-note') || {}).textContent")
        check(note and note == page.evaluate("(w) => FIVE_EN.notes[w]", xw), "festive result shows the English note")
        shot(page, "en-22-result-festive")
        check_layout(page, "festive result")
        ctx5.close()
        ctx.close()
        browser.close()

    real = [e for e in errors if "Scripts may close only the windows" not in e]
    check(not real, "no console errors %s" % real[:3])
    net = [u for u in requests if not u.startswith("file://")]
    check(not net, "no network requests %s" % net[:3])
    print("\nALL %d CHECKS PASSED" % len(T.passed))


if __name__ == "__main__":
    main()
