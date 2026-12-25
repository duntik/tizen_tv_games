#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080) and docs/preview.png (1280x720).

    python3 tests/screenshots.py

Real game, Chromium via Playwright, page from file://, keyboard only, the clock pinned (February for the ordinary
look, December for the festive one). Not part of run_all.sh: run it when the look of the game changes.
"""
import datetime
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
        browser.close()

    img = Image.open(play).convert("RGB").resize((1280, 720), Image.LANCZOS)
    img.save(ROOT / "docs" / "preview.png", optimize=True)
    print("  docs/preview.png (from %s)" % play.name)


if __name__ == "__main__":
    main()
