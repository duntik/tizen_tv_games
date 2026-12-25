#!/usr/bin/env python3
"""«Рисовалка» in English (the default on first launch, kit 1.3) and switching languages.

    python3 tests/test_english.py

TV from file:// at 1920x1080, keyboard events only; a local hub on 127.0.0.1:8932 and emulated iPhones (touch).
Checks: English home / how / settings / lobby / play / reveal / results / Telephone, English word lists by difficulty,
English views on the phones, no Russian on any TV screen, text ≥ 28 px, nothing clipped or outside the stage,
the language button and the settings row, the choice remembered across reloads, Christmas mode in English.
"""
import json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

CYR = re.compile(r"[А-Яа-яЁё]")


def st(tv, expr):
    return tv.evaluate("() => { const G = RisoApp.state(), L = RisoApp.live(); return (%s); }" % expr)


def open_en(browser, hub=HUB, day=OFF_SEASON, fast=True, ctx=None, url=URL_EN):
    ctx = ctx or browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('PARTY_URL', %s);" % json.dumps(hub))
    page.add_init_script(clock_script(day))
    if fast:
        page.add_init_script("window.RISO_TEST = %s;" % json.dumps(FAST))
    attach(page, tolerate_hub=True)
    page.goto(url)
    page.wait_for_timeout(400)
    return page


def clipped(tv):
    return tv.evaluate("""() => {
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


def english(tv, label):
    s = small_text(tv)
    check(not s, "%s: no text under 28 px %s" % (label, s[:2] if s else ""))
    o = overflow(tv)
    check(not o, "%s: nothing outside the stage %s" % (label, o[:2] if o else ""))
    c = clipped(tv)
    check(not c, "%s: no clipped text %s" % (label, c[:3]))
    txt = tv.evaluate("() => document.querySelector('.tv-stage').innerText + (document.querySelector('.tv-dialog') ? document.querySelector('.tv-dialog').innerText : '')")
    ru = CYR.findall(txt)
    check(not ru, "%s: no Russian on screen %s" % (label, "".join(ru)[:20]))


def phone_english(p, label):
    t = p.text()
    check(t and not CYR.search(t), "%s: phone shows English only (%s)" % (label, t.replace("\n", " | ")[:80]))


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        print("no hub: home, how to play, settings")
        tv = open_en(browser, hub=DEAD_HUB)
        check(tv.evaluate("() => [TV.lang, document.documentElement.lang].join()") == "en,en", "a fresh TV starts in English")
        check(tv.evaluate("() => localStorage.getItem('tv.lang')") is None, "nothing stored until the player chooses")
        W = tv.evaluate("() => { const W = RISO_WORDS_EN; return {kids: W.kids.length, base: W.base.length, hard: W.hard.length, ny: W.ny.length, ph: W.phrases.length}; }")
        check(W["kids"] >= 120 and W["base"] >= 400 and W["hard"] >= 100 and W["ny"] >= 80 and W["ph"] >= 100,
              "English prompts by difficulty: kids %(kids)d, everyday %(base)d, tricky %(hard)d, festive %(ny)d, phrases %(ph)d" % W)
        tv.wait_for_timeout(2500)
        check(tv.inner_text(".home-title") == "Doodle Party" and "Language: English" in tv.inner_text(".tv-stage"), "English home with the language button")
        check("Phones needed" in tv.inner_text(".home-warn"), "without the hub: one English line why")
        shot(tv, "en-01-home-nohub")
        english(tv, "home")
        explore(tv, "home (en)")
        ok(tv, "how")
        check("Points for speed" in tv.inner_text(".tv-stage"), "how to play in English")
        shot(tv, "en-02-how")
        english(tv, "how")
        tv.keyboard.press("Escape")
        ok(tv, "prefs")
        rows = tv.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.prefs-list .tv-btn'), b => b.getAttribute('data-id'))")
        check(rows[-1] == "lang" and "English" in tv.inner_text("[data-id=lang]"), "settings: the last row is Language: English")
        shot(tv, "en-03-prefs")
        english(tv, "prefs")
        explore(tv, "prefs (en)")
        tv.context.close()

        hub = start_hub()
        try:
            print("Guess the Drawing with three phones")
            tv = open_en(browser)
            check(wait(lambda: st(tv, "RisoApp.hub().code") and "online" in tv.inner_text(".hub-chip")), "home: the hub is found")
            ok(tv, "mode-classic")
            check(wait(lambda: screen(tv) == "lobby"), "lobby")
            code = wait(lambda: st(tv, "RisoApp.hub().code"))
            phones = [Phone(browser, code, n) for n in ["Amy", "Ben", "Cleo"]]
            check(wait(lambda: len(tv.query_selector_all(".pchip")) == 3), "three phones joined")
            check(wait(lambda: all(p.has("You’re in!") for p in phones)), "phones: “You’re in!”")
            phone_english(phones[0], "lobby")
            phones[0].shot("en-p01-lobby")
            sets = []
            for _ in range(4):
                sets.append(tv.inner_text("[data-id=set] .tv-btn-note").strip().lower() if tv.query_selector("[data-id=set] .tv-btn-note") else tv.inner_text("[data-id=set]").lower())
                ok(tv, "set")
            check(any("everyday" in s for s in sets) and any("kids" in s for s in sets) and any("tricky" in s for s in sets) and any("everything" in s for s in sets),
                  "word sets cycle: everyday → kids → tricky → everything %s" % sets)
            check("everyday" in tv.inner_text("[data-id=set]").lower(), "back on everyday words")
            shot(tv, "en-04-lobby")
            english(tv, "lobby")
            explore(tv, "lobby (en)")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "play"), "the game starts")
            by_name = dict((p.name, p) for p in phones)
            check(wait(lambda: st(tv, "G.turn && G.turn.phase") == "choose"), "the artist chooses")
            a = by_name[st(tv, "G.P[G.turn.artist].name")]
            g = [p for p in phones if p is not a]
            check(wait(lambda: len(a.page.query_selector_all(".opts .btn")) == 3), "three words on the artist's phone")
            choices = [b.inner_text() for b in a.page.query_selector_all(".opts .btn")]
            base = set(e.split("|")[0] for e in tv.evaluate("() => RISO_WORDS_EN.base"))
            check(all(c in base for c in choices), "the three words are English everyday words %s" % choices)
            check(wait(lambda: all(p.has("is choosing a word") for p in g)), "the others: “… is choosing a word”")
            check(a.has("Your turn!") and a.has("Choose what to draw"), "the artist: “Your turn! Choose what to draw”")
            phone_english(a, "choose")
            a.shot("en-p02-choose")
            shot(tv, "en-05-choose")
            english(tv, "choose")
            a.tap_option(0)
            check(wait(lambda: st(tv, "G.turn.phase") == "draw" and a.canvas()), "drawing")
            shown = st(tv, "G.turn.word").split("|")[0]
            check(a.page.inner_text(".dhead .dword") == shown, "the word above the canvas (%s)" % shown)
            a.circle(.5, .45, .25)
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 1, 5), "the stroke appears on the TV")
            check(wait(lambda: all(p.page.query_selector("#view input.input") for p in g)), "guessers get a text field")
            check(g[0].has("What is " + a.name + " drawing?"), "guess prompt in English")
            g[0].guess("xylophonical")
            check(wait(lambda: "xylophonical" in tv.inner_text(".feed")), "a wrong guess shows in the feed")
            g[1].guess(shown.upper())
            check(wait(lambda: "got it" in tv.inner_text(".feed").lower()), "the feed: “… got it! +N”")
            check(shown.lower() not in tv.inner_text(".feed").lower(), "the feed hides the answer")
            check(wait(lambda: g[1].has("Got it! +")), "the guesser's phone: “Got it! +N”")
            g[1].shot("en-p03-guessed")
            g[0].shot("en-p04-guess")
            shot(tv, "en-06-drawing")
            english(tv, "drawing")
            g[0].guess(shown)
            check(wait(lambda: st(tv, "G.turn.phase") == "reveal", 6), "everybody guessed: reveal")
            check(wait(lambda: shown in tv.inner_text(".overlay-word")), "the reveal shows the word")
            check(wait(lambda: a.has("It was")), "phones: “It was: …”")
            check(wait(lambda: a.has("for the guessed drawing")), "the artist: “You get +N for the guessed drawing”")
            phone_english(a, "reveal")
            shot(tv, "en-07-reveal")
            english(tv, "reveal")
            tv.keyboard.press("Escape")
            check(tv.evaluate("() => TV.dialogOpen()") and "Paused" in tv.inner_text(".tv-dialog"), "Back pauses: English dialog")
            english(tv, "pause")
            dialog_pick(tv, "Finish and see the results")
            check(wait(lambda: screen(tv) == "result", 8), "results")
            shot(tv, "en-08-result")
            english(tv, "result")
            check(wait(lambda: all(not CYR.search(p.text()) and p.text() for p in phones)), "result views on the phones are English")
            phones[0].shot("en-p05-result")
            st_en = tv.evaluate("() => [TV.store.get('stats-en'), TV.store.get('stats')]")
            check(st_en[0] and st_en[0].get("games", 0) >= 1 and st_en[1] is None, "English statistics are kept separately (stats-en), the Russian ones untouched")
            explore(tv, "result (en)")
            ok(tv, "menu") if tv.query_selector("[data-id=menu]") else tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home", 5)

            print("Telephone: step one in English")
            if screen(tv) != "home":
                tv.keyboard.press("Escape")
            ok(tv, "mode-chain")
            check(wait(lambda: screen(tv) == "lobby") and "Telephone" in tv.inner_text("[data-id=mode]"), "the lobby opens in Telephone mode")
            check("own phrases" in tv.inner_text("[data-id=set]") and "Caption time" in tv.inner_text("[data-id=more]"), "chain options in English")
            english(tv, "lobby telephone")
            okp = wait(lambda: len(tv.query_selector_all(".pchip")) == 3, 12)
            check(okp, "the three players are listed again in the next lobby (chips redrawn)")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "chain"), "Telephone starts")
            check(wait(lambda: all(p.page.query_selector("#view input.input") for p in phones)), "everybody gets a text field")
            check(all(p.has("Write a phrase") for p in phones), "…asking for a phrase")
            phone_english(phones[0], "chain write")
            phones[0].shot("en-p06-chain-write")
            shot(tv, "en-09-chain-write")
            english(tv, "chain write")
            for i, p in enumerate(phones):
                p.guess(["A cat in a hat", "A dog on a skateboard", "A whale in the bath"][i])
            check(wait(lambda: all(p.canvas() for p in phones), 15), "step 2: everybody draws")
            check(all(p.page.inner_text(".dhead .dword") in ("A cat in a hat", "A dog on a skateboard", "A whale in the bath") for p in phones), "each phone draws someone else's phrase")
            shot(tv, "en-10-chain-draw")
            english(tv, "chain draw")
            for p in phones:
                p.close()
            tv.context.close()

            print("switching languages")
            tv = open_en(browser)
            ok(tv, "tv-lang")
            tv.wait_for_function("() => window.RisoApp && TV.current() && TV.lang === 'ru'", timeout=8000)
            tv.wait_for_timeout(400)
            check(tv.evaluate("() => localStorage.getItem('tv.lang')") == "ru" and tv.inner_text(".home-title") == "Рисовалка", "the language button switches to Russian")
            check(tv.evaluate("() => RisoApp.state() === null || true") and "Язык: Русский" in tv.inner_text(".tv-stage"), "Russian button label")
            shot(tv, "en-11-home-ru")
            tv.reload(); tv.wait_for_function("() => window.RisoApp && window.TV && TV.current()", timeout=10000)
            check(tv.evaluate("() => TV.lang") == "ru", "Russian is remembered after a reload")
            ctx = tv.context
            tv.close()
            tv = open_en(browser, ctx=ctx)
            tv.wait_for_function("() => window.RisoApp && window.TV && TV.current()", timeout=10000)
            check(tv.evaluate("() => TV.lang") == "ru", "…and when the app is opened again")
            ok(tv, "prefs"); ok(tv, "lang")
            tv.wait_for_function("() => window.RisoApp && TV.current() && TV.lang === 'en'", timeout=8000)
            check(tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "the settings row switches back to English")
            ctx.close()

            print("Christmas mode in English")
            tv = open_en(browser, day=IN_SEASON)
            tv.wait_for_timeout(600)
            t = tv.inner_text("[data-id=mode-ny]") if tv.query_selector("[data-id=mode-ny]") else tv.inner_text(".mode--ny")
            check("Christmas Doodles" in t and "a surprise" in t, "festive tile in English without examples (%s)" % t.replace("\n", " | "))
            shot(tv, "en-12-home-christmas")
            english(tv, "home christmas")
            tv.context.close()
        finally:
            stop_hub(hub)
        browser.close()
    real = [e for e in errors if "ERR_CONNECTION_REFUSED" not in e and "ERR_UNSAFE_PORT" not in e]
    check(not real, "no console errors %s" % real[:3])
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
