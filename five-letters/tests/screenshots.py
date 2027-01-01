#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080, the phone 1170x1800) and
docs/preview.png (1280x720). 1.2.0 adds the Modes screen, four words, eight letters, the duel (TV and phone, with a
temporary Python hub on 127.0.0.1:8928) and the evil word in Russian.

    python3 tests/screenshots.py

Real game, Chromium via Playwright, page from file://, keyboard only, the clock pinned (February for the ordinary
look, December for the festive one). Not part of run_all.sh: run it when the look of the game changes.
"""
import datetime
import json
import random
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ROOT, URL, URL_EN, focus_id, goto_key, type_word  # noqa: E402

OUT = ROOT / "docs" / "screenshots"
FEB = datetime.datetime(2027, 2, 10, 18, 0, 0)
DEC = datetime.datetime(2026, 12, 24, 18, 0, 0)


def open_page(browser, url, when):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.clock.set_fixed_time(when)
    page.goto(url)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(900)
    return ctx, page


def save(page, name):
    page.wait_for_timeout(700)
    path = OUT / (name + ".png")
    page.screenshot(path=str(path))
    print("  " + str(path.relative_to(ROOT)))
    return path


def open_tile(page, tile, route):
    page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"daily\"]'))")
    for k in route:
        page.keyboard.press(k)
    assert focus_id(page) == tile, focus_id(page)
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)


def guesses_for(page, target):
    """three real answers that share letters with the target, at least one in the right place: a board worth showing"""
    words = page.evaluate("() => FiveLetters.answers.slice()")
    rnd = random.Random(5)
    rnd.shuffle(words)
    picked = []
    for need_green, common in ((False, 1), (True, 2), (True, 3)):
        for w in words:
            if w in picked or w == target or len(set(w)) < 5:
                continue
            greens = sum(a == b for a, b in zip(w, target))
            if len(set(w) & set(target)) == common and (greens >= 1) == need_green and greens < 3:
                picked.append(w)
                break
    return picked


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        ctx, page = open_page(browser, URL_EN, FEB)
        save(page, "01-home-en")

        open_tile(page, "free", ["ArrowDown"])
        target = page.evaluate("() => JSON.parse(localStorage.getItem('tv.five-letters.free-en')).answer")
        tries = guesses_for(page, target)
        for w in tries:
            type_word(page, w)
            page.wait_for_timeout(1400)
        for ch in target[:2]:
            goto_key(page, "k-" + ch)
            page.keyboard.press("Enter")
        goto_key(page, "k-" + target[2])
        play = save(page, "02-play-en")

        for _ in range(2):
            page.keyboard.press("Escape")             # Back deletes the two letters
        type_word(page, target)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=8000)
        page.wait_for_timeout(600)
        save(page, "03-result-en")
        ctx.close()

        ctx, page = open_page(browser, URL, FEB)
        save(page, "04-home-ru")
        ctx.close()

        ctx, page = open_page(browser, URL_EN, DEC)
        save(page, "05-festive-en")
        ctx.close()

        modes_shots(browser)
        browser.close()

    img = Image.open(play).convert("RGB").resize((1280, 720), Image.LANCZOS)
    img.save(ROOT / "docs" / "preview.png", optimize=True)
    print("  docs/preview.png (from %s)" % play.name)


def play_words(page, words):
    for w in words:
        type_word(page, w)
        page.wait_for_timeout(1500)


def some_words(page, n, avoid, count, seed):
    words = page.evaluate("(n) => FiveLetters.answersOf(n).map(FiveLetters.norm)", n)
    rnd = random.Random(seed)
    rnd.shuffle(words)
    out = []
    for w in words:
        if w not in avoid and len(set(w)) == n and all(len(set(w) & set(a)) >= 2 for a in avoid[:1]):
            out.append(w)
        if len(out) >= count:
            break
    return out


def modes_shots(browser):
    import test_duel_party as D
    ctx, page = open_page(browser, URL_EN, FEB)
    page.evaluate("() => TV.go('modes')")
    page.wait_for_timeout(500)
    page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"m-multi4\"]'))")
    save(page, "06-modes-en")

    page.evaluate("() => { TV.home(); TV.go('game', {mode: 'multi4-5'}); }")
    page.wait_for_timeout(500)
    g = json.loads(page.evaluate("() => localStorage.getItem('tv.five-letters.multi4-5-en')"))
    targets = [page.evaluate("(w) => FiveLetters.norm(w)", w) for w in g["answers"]]
    play_words(page, some_words(page, 5, targets, 2, 3) + [targets[1]] + some_words(page, 5, targets, 1, 8))
    goto_key(page, "k-" + targets[0][0]); page.keyboard.press("Enter")
    goto_key(page, "k-" + targets[0][1])
    save(page, "07-four-words-en")

    page.evaluate("() => { TV.home(); TV.go('game', {mode: 'free8'}); }")
    page.wait_for_timeout(500)
    g = json.loads(page.evaluate("() => localStorage.getItem('tv.five-letters.free8-en')"))
    t = page.evaluate("(w) => FiveLetters.norm(w)", g["answer"])
    play_words(page, some_words(page, 8, [t], 2, 5))
    goto_key(page, "k-" + t[0])
    save(page, "08-eight-letters-en")
    ctx.close()

    tmp = __import__("tempfile").mkdtemp(prefix="fl-shots-hub-")
    D.PORT = 8928
    D.HUB = "http://127.0.0.1:8928"
    hub = D.start_hub(tmp)
    try:
        ctx, page = open_page(browser, URL_EN, FEB)
        base = D.serve_static(str(ROOT / "src"))
        page.goto("%s/index.html?hub=%s" % (base, D.HUB))
        page.wait_for_function("() => TV.current() && TV.current().name === 'home'")
        page.evaluate("() => TV.go('duel')")
        code = None
        for _ in range(100):
            code = page.evaluate("() => FiveLettersDuel.hub().code")
            if code:
                break
            page.wait_for_timeout(100)
        phones = []
        for name in ("Anna", "Ben", "Cara"):
            ph = D.Phone(browser, {"viewport": {"width": 390, "height": 600}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}, name)
            ph.join(code)
            phones.append(ph)
        page.wait_for_timeout(1500)
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
        page.keyboard.press("Enter")
        page.wait_for_timeout(800)
        d = page.evaluate("() => FiveLettersDuel.state()")
        t = page.evaluate("(w) => FiveLetters.norm(w)", d["cur"]["answer"])
        ws = [w for w in some_words(page, 5, [t], 10, 2) if w[0] != t[0]][:2]
        phones[0].send(ws[0])
        page.wait_for_timeout(1800)
        phones[1].send(ws[1])
        page.wait_for_timeout(1800)
        goto_key(page, "k-" + t[0]); page.keyboard.press("Enter")
        goto_key(page, "k-" + t[1])
        save(page, "09-duel-en")
        phones[0].page.wait_for_timeout(500)
        path = OUT / "10-phone-en.png"
        phones[0].page.screenshot(path=str(path))
        print("  " + str(path.relative_to(ROOT)))
        page.evaluate("() => { const r = FiveLettersDuel.room(); if (r) r.close(); }")
        ctx.close()
        for ph in phones:
            ph.ctx.close()
    finally:
        hub.terminate()

    ctx, page = open_page(browser, URL, FEB)
    page.evaluate("() => { TV.go('game', {mode: 'evil5'}); }")
    page.wait_for_timeout(500)
    first = ["пират", "слоны"]
    words = page.evaluate("() => FiveLetters.answersOf(5).map(FiveLetters.norm)")
    play_words(page, [w for w in first if w in words][:2] or words[:2])
    save(page, "11-evil-ru")
    ctx.close()


if __name__ == "__main__":
    main()
