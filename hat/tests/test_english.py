#!/usr/bin/env python3
"""«Шляпа» in English (the default on first launch, kit 1.3) and switching languages.

    python3 tests/test_english.py

TV from file:// at 1920x1080 driven with keyboard events only. Part 1 has no hub (dead port); part 2 runs a local hub on
127.0.0.1:8931 with three emulated phones (touch) and checks that the room and every view the game sends are English.
"""
import sys, time, re
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright
from test_party import IPHONE, wait, join, has, word_on, act, pshot

CYR = re.compile(r"[А-Яа-яЁё]")


def app(tv, expr):
    return tv.evaluate("() => { const S = HatApp.state(), L = HatApp.live(); return (%s); }" % expr)


def cut_text(page):
    return page.evaluate("""() => {
      const bad = [];
      document.querySelectorAll('.tv-stage .tv-screen:not([hidden]) *, .tv-dialog *').forEach(el => {
        if (el.closest('svg')) return;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
        const cs = getComputedStyle(el);
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (own && el.scrollWidth > el.clientWidth + 2 && (cs.whiteSpace === 'nowrap' || cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis'))
          bad.push(el.className + ':' + el.textContent.trim().slice(0, 30));
      });
      return bad;
    }""")


def english(tv, label, allow=()):
    check(small_text(tv) == [], "%s: no text below 28px %s" % (label, small_text(tv)[:2]))
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:3]))
    c = cut_text(tv)
    check(c == [], "%s: no clipped text %s" % (label, c[:3]))
    txt = tv.evaluate("() => document.querySelector('.tv-stage').innerText + (document.querySelector('.tv-dialog') ? document.querySelector('.tv-dialog').innerText : '')")
    for a in allow:
        txt = txt.replace(a, "")
    ru = CYR.findall(txt)
    check(not ru, "%s: no Russian on screen %s" % (label, "".join(ru)[:20]))


def dialog_pick(tv, label):
    for _ in range(8):
        if focus_text(tv) == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press("ArrowDown")
    raise AssertionError("no dialog button %r" % label)


def new_page(browser, today=OFF_SEASON, ctx=None, url=URL_EN):
    ctx = ctx or browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, today))
    page = ctx.new_page()
    attach(page, tolerate_hub=True)
    page.goto(url)
    page.wait_for_function("() => window.HatApp && TV.current()")
    return ctx, page


def words_of(tv, sid):
    return set(tv.evaluate("(id) => HatApp.sets().filter(s => s.id === id)[0].words", sid))


def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, tv = new_page(browser)

        print("English by default, English content")
        check(tv.evaluate("() => [TV.lang, document.documentElement.lang, HatApp.lang()].join()") == "en,en,en", "fresh TV starts in English")
        check(tv.evaluate("() => localStorage.getItem('tv.lang')") is None, "nothing is stored until the player chooses")
        sets = tv.evaluate("() => HatApp.sets().map(s => [s.id, s.title, s.words.length])")
        check([s[0] for s in sets] == ["easy", "medium", "hard", "kino", "food", "animals", "jobs", "travel", "kids", "newyear"], "the same ten set ids as in Russian")
        check(all(not CYR.search(s[1]) for s in sets) and sets[0][1] == "Easy", "English set titles %s" % [s[1] for s in sets][:4])
        total = tv.evaluate("() => { const a = {}; HatApp.sets().forEach(s => s.words.forEach(w => a[w] = 1)); return Object.keys(a).length; }")
        check(total >= 1900, "%d distinct English words" % total)
        check(tv.evaluate("() => HatApp.sets().every(s => s.words.every(w => !/[А-Яа-яЁё]/.test(w)))"), "no Cyrillic in the English words")
        check(tv.evaluate("() => Hat.TEAM_NAMES[0] + '|' + Hat.VARIANTS.hat.title + '|' + Hat.VARIANTS.croc.title") == "Cats|Hat Game|Charades", "English team names and game names")
        tv.wait_for_timeout(3200)
        check(tv.inner_text("[data-hubchip]") == "Phones unavailable", "hub chip in English")
        check(tv.inner_text(".home-title") == "Hat Game", "home title")
        shot(tv, "en-01-home")
        english(tv, "home")
        explore(tv, "home (en)")

        ok(tv, "how")
        check("Split into teams" in tv.inner_text(".tv-stage"), "how to play in English")
        shot(tv, "en-02-how")
        english(tv, "how")
        tv.keyboard.press("Enter")
        ok(tv, "prefs")
        rows = tv.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.prefs-list .tv-btn'), b => b.getAttribute('data-id'))")
        check(rows[-1] == "lang" and "English" in tv.inner_text("[data-id=lang]"), "settings: the last row is Language: English")
        shot(tv, "en-03-prefs")
        english(tv, "prefs")
        explore(tv, "prefs (en)")
        tv.keyboard.press("Escape")

        print("Alias, two teams, word on the TV")
        ok(tv, "v-alias")
        check(screen(tv) == "setup", "setup")
        check(tv.inner_text("[data-id=team-0]").strip().endswith("Cats") and "2 teams" in tv.inner_text(".tv-stage"), "English chips and default team names")
        ok(tv, "sec-30"); ok(tv, "len-20"); ok(tv, "set-easy")
        check("Everyday things" in tv.inner_text(".set-note"), "English set note (%s)" % tv.inner_text(".set-note"))
        shot(tv, "en-04-setup")
        english(tv, "setup")
        explore(tv, "setup (en)")
        ok(tv, "team-1")
        check(screen(tv) == "names" and tv.locator(".names .tv-btn").count() == 20, "20 English team names")
        shot(tv, "en-05-names")
        english(tv, "names")
        tv.keyboard.press("Escape")
        pr = tv.evaluate("() => TV.store.get('setup-en')")
        check(pr and pr["setId"] == "easy" and pr["names"][0] == "Cats", "English setup is stored separately (setup-en)")
        check(tv.evaluate("() => TV.store.get('setup')") is None, "the Russian setup is untouched")
        ok(tv, "next")
        tv.wait_for_timeout(3000)
        check(screen(tv) == "lobby" and "Phones unavailable" in tv.inner_text(".join"), "lobby without the hub, in English")
        shot(tv, "en-06-lobby-no-hub")
        english(tv, "lobby")
        ok(tv, "start")
        check(app(tv, "L.phase") == "intro" and "Describe it" in tv.inner_text(".tv-stage"), "intro: Describe it")
        shot(tv, "en-07-intro")
        english(tv, "intro")
        tv.keyboard.press("Enter")
        check("Turn away!" in tv.inner_text(".turnaway") and "Cats" in tv.inner_text(".turnaway"), "Turn away! names the team")
        shot(tv, "en-08-ready")
        english(tv, "ready")
        tv.keyboard.press("Enter")
        w0 = app(tv, "L.turn.cur")
        easy = words_of(tv, "easy")
        check(w0 in easy and tv.inner_text(".wordcard-word").lower() == w0.lower(), "an English easy word on the TV (%s)" % w0)
        shot(tv, "en-09-turn")
        english(tv, "turn", allow=())
        for _ in range(20):
            tv.keyboard.press("Enter")
        tv.keyboard.press("ArrowRight")
        tv.keyboard.press("Escape")
        check("Paused" in tv.inner_text(".tv-dialog"), "pause dialog in English")
        shot(tv, "en-10-pause")
        english(tv, "pause")
        dialog_pick(tv, "End the turn")
        check(app(tv, "L.phase") == "review" and "Turn over" in tv.inner_text(".tv-stage"), "review in English")
        check("guessed 20" in tv.inner_text(".review-break"), "breakdown: guessed 20 (%s)" % tv.inner_text(".review-break"))
        shot(tv, "en-11-review")
        english(tv, "review")
        ok(tv, "commit")
        check(app(tv, "S.scores") == [20, 0], "20 points for the Cats")
        tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
        tv.keyboard.press("Enter")
        tv.keyboard.press("Escape"); dialog_pick(tv, "End the turn"); ok(tv, "commit")
        check(screen(tv) == "result", "the lap is over and 20 is reached: result")
        res = tv.inner_text(".tv-stage")
        check("winner" in res.lower() and "Cats" in res and "20 points" in res, "result in English (%s)" % res[:120].replace("\n", " | "))
        shot(tv, "en-12-result")
        english(tv, "result")
        explore(tv, "result (en)")
        st = tv.evaluate("() => TV.store.get('stats-en')")
        check(st and st["games"] == 1, "English statistics stored separately")
        ok(tv, "menu")

        print("Hat Game: three rounds with 20 words")
        ok(tv, "v-hat")
        ok(tv, "len-20"); ok(tv, "set-animals"); ok(tv, "next"); ok(tv, "start")
        animals = words_of(tv, "animals") | words_of(tv, "easy") | words_of(tv, "medium") | words_of(tv, "hard")
        check(set(app(tv, "S.all")) <= animals and len(app(tv, "S.all")) == 20, "20 English words in the hat")
        for rnd, title in enumerate(["Describe it", "Act it out", "One word"]):
            check(app(tv, "L.phase") == "intro" and title in tv.inner_text(".tv-stage"), "round %d intro: %s" % (rnd + 1, title))
            if rnd == 1:
                shot(tv, "en-13-intro-round2")
                english(tv, "intro round 2")
            tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
            for _ in range(20):
                tv.keyboard.press("Enter")
            tv.wait_for_function("() => HatApp.live().phase === 'review'", timeout=6000)
            check("The hat is empty" in tv.inner_text(".tv-toast"), "toast: The hat is empty!")
            ok(tv, "commit")
            tv.wait_for_timeout(300)
        check(screen(tv) == "result", "after three rounds: result")
        rb = tv.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.bar-rounds'), e => e.textContent).join(' | ')")
        check("describe" in rb and "act" in rb and "one word" in rb and not CYR.search(rb), "round breakdown in English (%s)" % rb)
        shot(tv, "en-14-result-hat")
        english(tv, "result hat")
        ok(tv, "menu")

        print("switch to Russian on the home screen, back in the settings")
        ok(tv, "tv-lang")
        tv.wait_for_function("() => window.HatApp && TV.current() && TV.lang === 'ru'")
        check(tv.evaluate("() => localStorage.getItem('tv.lang')") == "ru", "OK on the language button stores Russian")
        tv.wait_for_timeout(600)
        check(tv.inner_text(".home-title") == "Шляпа" and "Язык: Русский" in tv.inner_text(".tv-stage"), "home redrawn in Russian")
        check(tv.evaluate("() => HatApp.sets()[0].title") == "Лёгкие", "Russian words after the switch")
        shot(tv, "en-15-home-ru")
        tv.reload(); tv.wait_for_function("() => window.HatApp && TV.current()")
        check(tv.evaluate("() => TV.lang") == "ru", "Russian is remembered after a reload")
        tv.close()
        tv = ctx.new_page(); attach(tv, tolerate_hub=True); tv.goto(URL_EN); tv.wait_for_function("() => window.HatApp && TV.current()")
        check(tv.evaluate("() => TV.lang") == "ru", "…and when the app is opened again")
        ok(tv, "prefs"); ok(tv, "lang")
        tv.wait_for_function("() => window.HatApp && TV.current() && TV.lang === 'en'")
        check(tv.evaluate("() => localStorage.getItem('tv.lang')") == "en" and tv.evaluate("() => TV.store.get('stats-en').games") == 2,
              "settings switch back to English; English statistics are still there")
        ctx.close()

        print("Christmas mode in English")
        ctx, tv = new_page(browser, today=IN_SEASON)
        tv.wait_for_timeout(500)
        t = tv.inner_text("[data-id=v-newyear]")
        check("Christmas Hat Game" in t and "Festive words — a surprise" in t, "festive tile in English, no examples")
        shot(tv, "en-16-home-christmas")
        english(tv, "home christmas")
        ok(tv, "v-newyear")
        check(tv.evaluate("() => HatApp.newYear().festive") and "Christmas" in tv.inner_text(".tv-stage"), "festive setup")
        shot(tv, "en-17-setup-christmas")
        english(tv, "setup christmas")
        ok(tv, "next"); ok(tv, "start"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
        ny = words_of(tv, "newyear")
        check(app(tv, "L.turn.cur") in ny, "a festive English word (%s)" % app(tv, "L.turn.cur"))
        shot(tv, "en-18-turn-christmas")
        english(tv, "turn christmas")
        ctx.close()

        print("phones: the room and every view are English")
        hub = start_hub()
        try:
            ctx, tv = new_page(browser)
            check(wait(lambda: tv.evaluate("() => HatApp.hub().usable")), "TV opens a room on the hub")
            join_url = tv.evaluate("() => HatApp.hub().joinUrl")
            check("l=en" in join_url, "the join link carries the TV language (%s)" % join_url)
            ok(tv, "v-croc"); ok(tv, "sec-30"); ok(tv, "set-kids"); ok(tv, "next")
            shot(tv, "en-19-lobby-hub")
            english(tv, "lobby with hub", allow=())
            ctxs = [browser.new_context(**IPHONE) for _ in range(3)]
            A = join(ctxs[0], join_url, "Amy")
            B = join(ctxs[1], join_url, "Ben")
            C = join(ctxs[2], join_url, "Cleo")
            check(wait(lambda: all(x.locator(".opts .btn").count() == 2 for x in (A, B, C))), "three phones get the team choice")
            check(has(A, "Choose your team") and has(A, "Hi, Amy!"), "team choice in English")
            pshot(A, "en-30-phone-team-choice")
            A.locator(".opts .btn").nth(0).tap(); B.locator(".opts .btn").nth(0).tap(); C.locator(".opts .btn").nth(1).tap()
            check(wait(lambda: has(A, "You are in team “Cats”")), "phone confirms the team in English")
            ok(tv, "start")
            check(wait(lambda: has(A, "Act it out") or has(B, "Act it out")), "intro rules on the phones in English")
            pshot(A, "en-31-phone-intro")
            tv.keyboard.press("Enter")
            exp = app(tv, "L.explainer && L.explainer.name")
            E = A if exp == "Amy" else B
            O = B if E is A else A
            check(wait(lambda: has(E, "Your turn!") and has(E, "Start")), "the explainer gets “Your turn!” with a Start button")
            check(wait(lambda: has(O, "Explaining: " + exp)), "the teammate sees who explains")
            pshot(E, "en-32-phone-your-turn")
            E.locator(".buzz").tap()
            check(wait(lambda: word_on(E) is not None), "the word card arrives on the explainer's phone")
            w = word_on(E)
            check(w.lower() == app(tv, "L.turn.cur").lower() and w.lower() in {x.lower() for x in words_of(tv, "kids") | words_of(tv, "easy") | words_of(tv, "medium") | words_of(tv, "hard")},
                  "an English word on the phone (%s)" % w)
            labels = E.locator(".actions .btn").all_inner_texts()
            check([l.strip().lower() for l in labels] == ["got it", "skip", "mistake"], "card buttons in English %s" % labels)
            check(not CYR.search(E.inner_text("#app")), "nothing Russian on the explainer's phone")
            check(not CYR.search(C.inner_text("#app")) and has(C, "Now playing"), "the other team's phone is English too")
            pshot(E, "en-33-phone-card")
            pshot(C, "en-34-phone-other-team")
            act(E, 0, tv)
            check(app(tv, "L.turn.words[0].res") == "ok", "a tap on “Got it” counts on the TV")
            english(tv, "turn with phones")
            shot(tv, "en-20-turn-phone")
            for x in ctxs:
                x.close()
            ctx.close()
        finally:
            stop_hub(hub)
        browser.close()
    real = [e for e in errors if "ERR_CONNECTION_REFUSED" not in e]
    check(real == [], "no console errors %s" % real[:3])
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
