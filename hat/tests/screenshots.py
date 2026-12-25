#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080) and docs/preview.png (1280x720).

    python3 tests/screenshots.py

Real game, Chromium via Playwright: the TV page from file:// driven with the keyboard only, a temporary hub on
127.0.0.1:8933 and three emulated iPhones (touch) with English names. Not part of run_all.sh: run it when the look of
the game changes.
"""
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
from common import ROOT, URL, URL_EN, OFF_SEASON, IN_SEASON, ok  # noqa: E402
from test_party import IPHONE, wait, join, word_on  # noqa: E402

common.PORT = 8933                      # not the test port: the suites may run at the same time
common.HUB = "http://127.0.0.1:%d" % common.PORT
OUT = ROOT / "docs" / "screenshots"
BG = (11, 10, 16)


def app(tv, expr):
    return tv.evaluate("() => { const S = HatApp.state(), L = HatApp.live(); return (%s); }" % expr)


def open_tv(browser, url=URL_EN, today=OFF_SEASON):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (common.HUB, today))
    page = ctx.new_page()
    page.goto(url)
    page.wait_for_function("() => window.HatApp && TV.current()")
    wait(lambda: page.evaluate("() => HatApp.hub().usable"), 8)
    page.wait_for_timeout(1200)
    return ctx, page


def save(page, name):
    page.wait_for_timeout(600)
    path = OUT / (name + ".png")
    page.screenshot(path=str(path))
    print("  " + str(path.relative_to(ROOT)))
    return path


def phone_collage(shots, out):
    """phone screenshots side by side on the game's dark background, 1920x1080"""
    canvas = Image.new("RGB", (1920, 1080), BG)
    h = 940
    imgs = [Image.open(s).convert("RGB") for s in shots]
    imgs = [im.resize((round(im.width * h / im.height), h), Image.LANCZOS) for im in imgs]
    gap = 70
    x = (1920 - sum(im.width for im in imgs) - gap * (len(imgs) - 1)) // 2
    for im in imgs:
        mask = Image.new("L", im.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=44, fill=255)
        canvas.paste(im, (x, (1080 - h) // 2), mask)
        x += im.width + gap
    canvas.save(out, optimize=True)
    print("  " + str(out.relative_to(ROOT)))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="hat-docs-"))
    hub = common.start_hub()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = open_tv(browser)
            home = save(tv, "01-home-en")

            # Hat Game, two teams, the word on the TV (nobody has joined with a phone)
            ok(tv, "v-hat")
            ok(tv, "len-20"); ok(tv, "set-easy"); ok(tv, "next")
            tv.wait_for_timeout(500)
            ok(tv, "start")
            tv.keyboard.press("Enter")          # intro -> «Turn away!»
            tv.keyboard.press("Enter")          # the turn starts
            for _ in range(3):
                tv.wait_for_timeout(700)
                tv.keyboard.press("Enter")      # three words guessed
            save(tv, "02-play-en")
            ctx.close()

            # phones: team choice, the explainer's card, the other team
            ctx, tv = open_tv(browser)
            join_url = tv.evaluate("() => HatApp.hub().joinUrl")
            ok(tv, "v-croc"); ok(tv, "sec-60"); ok(tv, "set-easy"); ok(tv, "next")
            ctxs = [browser.new_context(**IPHONE) for _ in range(4)]
            names = ["Amy", "Ben", "Cleo", "Dan"]
            ph = [join(c, join_url, n) for c, n in zip(ctxs, names)]
            assert wait(lambda: all(x.locator(".opts .btn").count() == 2 for x in ph), 15), "team choice"
            ph[0].wait_for_timeout(400)
            ph[0].screenshot(path=str(tmp / "doc-phone-team.png"))
            for i, x in enumerate(ph):
                x.locator(".opts .btn").nth(i % 2).tap()
            tv.wait_for_timeout(800)
            ok(tv, "start")
            tv.keyboard.press("Enter")
            exp = app(tv, "L.explainer && L.explainer.name")
            E = ph[names.index(exp)]
            assert wait(lambda: E.locator(".buzz").count() > 0, 10), "start button on the explainer's phone"
            E.locator(".buzz").tap()
            assert wait(lambda: word_on(E) is not None, 10), "word card"
            E.wait_for_timeout(500)
            E.screenshot(path=str(tmp / "doc-phone-card.png"))
            other = [x for i, x in enumerate(ph) if i % 2 != names.index(exp) % 2][0]
            other.wait_for_timeout(300)
            other.screenshot(path=str(tmp / "doc-phone-other.png"))
            phone_collage([tmp / "doc-phone-team.png", tmp / "doc-phone-card.png", tmp / "doc-phone-other.png"],
                          OUT / "03-phone-en.png")
            for c in ctxs:
                c.close()
            ctx.close()

            ctx, tv = open_tv(browser, url=URL)
            save(tv, "04-home-ru")
            ctx.close()

            ctx, tv = open_tv(browser, today=IN_SEASON)
            save(tv, "05-festive-en")
            ctx.close()
            browser.close()
    finally:
        common.stop_hub(hub)

    Image.open(home).convert("RGB").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    print("  docs/preview.png (from %s)" % home.name)


if __name__ == "__main__":
    main()
