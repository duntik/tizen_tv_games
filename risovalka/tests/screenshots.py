#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080) and docs/preview.png (1280x720).

    python3 tests/screenshots.py

Real game, Chromium via Playwright: the TV page from file:// driven with the keyboard only, a temporary hub on
127.0.0.1:8934 and four emulated iPhones (touch) with English names. The artist really draws with touch strokes; if
none of the three words offered is one of the simple pictures below, the turn is played out and the next artist
tries. Not part of run_all.sh: run it when the look of the game changes.
"""
import json
import math
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
from common import ROOT, URL_EN, URL, OFF_SEASON, IN_SEASON, Phone, clock_script, ok, screen, wait  # noqa: E402

common.PORT = 8934                      # not the test port: the suites may run at the same time
common.HUB = "http://127.0.0.1:%d" % common.PORT
OUT = ROOT / "docs" / "screenshots"
BG = (21, 22, 30)
TIMES = {"draw": 120, "choose": 30, "reveal": 3, "chainDraw": 60, "chainText": 45}
BLACK, RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE, BROWN = range(8)


# ------------------------------------------------------------------ simple pictures (square 0..1 space, y down)
def arc(cx, cy, rx, ry, a0=0.0, a1=360.0, n=28):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
            for i in range(n + 1)]


def circ(cx, cy, r, n=28):
    return arc(cx, cy, r, r, 0, 360, n)


def poly(*pts):
    return list(pts) + [pts[0]]


def seg(*pts):
    return list(pts)


def star(cx, cy, r):
    pts = []
    for i in range(10):
        a = math.radians(-90 + 36 * i)
        rr = r if i % 2 == 0 else r * 0.42
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return pts + [pts[0]]


PICTURES = {
    "sun": [(ORANGE, circ(.5, .5, .17))] + [(ORANGE, seg((.5 + .23 * math.cos(math.radians(a)), .5 + .23 * math.sin(math.radians(a))),
                                                         (.5 + .34 * math.cos(math.radians(a)), .5 + .34 * math.sin(math.radians(a)))))
                                            for a in range(0, 360, 45)],
    "house": [(BROWN, poly((.25, .5), (.75, .5), (.75, .88), (.25, .88))), (RED, seg((.18, .52), (.5, .2), (.82, .52))),
              (BLUE, poly((.33, .58), (.45, .58), (.45, .7), (.33, .7))), (BROWN, seg((.56, .88), (.56, .66), (.67, .66), (.67, .88)))],
    "tree": [(BROWN, poly((.45, .62), (.55, .62), (.55, .9), (.45, .9))), (GREEN, circ(.5, .42, .22)), (GREEN, circ(.4, .36, .08))],
    "flower": [(GREEN, seg((.5, .5), (.5, .92))), (GREEN, arc(.58, .74, .08, .04, 180, 540))]
              + [(RED, circ(.5 + .12 * math.cos(math.radians(a)), .36 + .12 * math.sin(math.radians(a)), .07)) for a in range(0, 360, 60)]
              + [(YELLOW, circ(.5, .36, .05))],
    "apple": [(RED, circ(.5, .58, .25)), (BROWN, seg((.5, .34), (.53, .22))), (GREEN, arc(.6, .25, .07, .035, 0, 360))],
    "balloon": [(RED, arc(.5, .36, .18, .23)), (BLACK, seg((.5, .59), (.47, .67), (.53, .75), (.47, .83), (.52, .92)))],
    "moon": [(YELLOW, arc(.5, .5, .3, .3, 60, 300)), (YELLOW, arc(.62, .5, .24, .24, 110, 250))],
    "star": [(YELLOW, star(.5, .52, .36))],
    "heart": [(RED, [(.5 + .022 * 16 * math.sin(t) ** 3, .5 - .022 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)))
                     for t in [2 * math.pi * i / 40 for i in range(41)]])],
    "smile": [(ORANGE, circ(.5, .5, .32)), (BLACK, circ(.39, .42, .04)), (BLACK, circ(.61, .42, .04)), (RED, arc(.5, .55, .17, .13, 15, 165))],
    "snowman": [(BLUE, circ(.5, .72, .19)), (BLUE, circ(.5, .42, .13)), (BLACK, circ(.46, .39, .015, 8)), (BLACK, circ(.54, .39, .015, 8)),
                (ORANGE, seg((.5, .44), (.62, .46), (.5, .47))), (BLACK, poly((.4, .29), (.6, .29), (.57, .15), (.43, .15)))],
    "fish": [(BLUE, arc(.45, .5, .26, .15)), (BLUE, seg((.7, .5), (.88, .36), (.88, .64), (.7, .5))), (BLACK, circ(.3, .46, .025, 10))],
    "cat": [(ORANGE, circ(.5, .55, .26)), (ORANGE, seg((.3, .4), (.32, .18), (.45, .3))), (ORANGE, seg((.55, .3), (.68, .18), (.7, .4))),
            (GREEN, circ(.41, .5, .04)), (GREEN, circ(.59, .5, .04)), (PURPLE, seg((.46, .62), (.5, .66), (.54, .62))),
            (BLACK, seg((.38, .64), (.18, .6))), (BLACK, seg((.38, .68), (.18, .72))), (BLACK, seg((.62, .64), (.82, .6))), (BLACK, seg((.62, .68), (.82, .72)))],
    "kite": [(PURPLE, poly((.5, .12), (.72, .4), (.5, .7), (.28, .4))), (PURPLE, seg((.5, .12), (.5, .7))), (PURPLE, seg((.28, .4), (.72, .4))),
             (BLACK, seg((.5, .7), (.44, .78), (.56, .84), (.46, .92)))],
    "ice cream": [(BROWN, seg((.32, .46), (.5, .92), (.68, .46))), (PURPLE, arc(.5, .42, .2, .16, 180, 360)), (PURPLE, seg((.3, .44), (.7, .44)))],
    "mushroom": [(RED, arc(.5, .5, .3, .22, 180, 360)), (RED, seg((.2, .5), (.8, .5))), (BROWN, poly((.42, .5), (.58, .5), (.6, .85), (.4, .85)))],
    "umbrella": [(BLUE, arc(.5, .45, .34, .26, 180, 360)), (BLUE, seg((.16, .45), (.84, .45))), (BLACK, seg((.5, .19), (.5, .8))),
                 (BLACK, arc(.56, .8, .06, .06, 0, 180, 10))],
    "clock": [(BLACK, circ(.5, .5, .33)), (RED, seg((.5, .5), (.5, .27))), (RED, seg((.5, .5), (.66, .58)))]
             + [(BLACK, seg((.5 + .28 * math.cos(math.radians(a)), .5 + .28 * math.sin(math.radians(a))),
                            (.5 + .32 * math.cos(math.radians(a)), .5 + .32 * math.sin(math.radians(a))))) for a in range(0, 360, 30)],
    "cup": [(BLUE, seg((.3, .35), (.34, .78), (.62, .78), (.66, .35), (.3, .35))), (BLUE, arc(.68, .52, .1, .12, -90, 90)),
            (BLACK, seg((.42, .28), (.45, .18))), (BLACK, seg((.54, .28), (.57, .18)))],
    "car": [(RED, poly((.12, .55), (.88, .55), (.88, .72), (.12, .72))), (RED, seg((.28, .55), (.36, .38), (.64, .38), (.72, .55))),
            (BLACK, circ(.3, .74, .08)), (BLACK, circ(.7, .74, .08))],
    "boat": [(BROWN, seg((.15, .62), (.85, .62), (.72, .8), (.28, .8), (.15, .62))), (BLACK, seg((.5, .62), (.5, .15))),
             (RED, seg((.5, .18), (.75, .55), (.5, .55)))],
    "rainbow": [(RED, arc(.5, .75, .4, .4, 180, 360)), (ORANGE, arc(.5, .75, .33, .33, 180, 360)), (YELLOW, arc(.5, .75, .26, .26, 180, 360)),
                (GREEN, arc(.5, .75, .19, .19, 180, 360)), (BLUE, arc(.5, .75, .12, .12, 180, 360))],
    "cloud": [(BLUE, arc(.35, .55, .14, .12, 90, 270)), (BLUE, arc(.5, .45, .16, .14, 180, 360)), (BLUE, arc(.66, .55, .14, .12, 270, 450)),
              (BLUE, seg((.35, .67), (.66, .67)))],
    "candle": [(RED, poly((.42, .4), (.58, .4), (.58, .88), (.42, .88))), (ORANGE, seg((.5, .38), (.44, .3), (.5, .16), (.56, .3), (.5, .38)))],
    "rocket": [(BLUE, seg((.42, .78), (.42, .38), (.5, .14), (.58, .38), (.58, .78), (.42, .78))), (RED, seg((.42, .62), (.32, .8), (.42, .78))),
               (RED, seg((.58, .62), (.68, .8), (.58, .78))), (BLACK, circ(.5, .42, .05)), (ORANGE, seg((.46, .8), (.5, .92), (.54, .8)))],
}
WRONG = {"sun": "A flower?", "house": "A barn", "tree": "Broccoli!", "flower": "A sun", "apple": "A tomato", "balloon": "A lollipop",
         "moon": "A banana", "star": "Starfish", "heart": "A strawberry", "smile": "A pizza", "snowman": "A cake", "fish": "A bird",
         "cat": "A tiger", "kite": "A diamond", "ice cream": "A torch", "mushroom": "An umbrella", "umbrella": "A mushroom",
         "clock": "A plate", "cup": "A teapot", "egg": "A potato", "car": "A bus", "boat": "A shoe", "rainbow": "A bridge",
         "cloud": "A sheep", "candle": "Fire", "rocket": "A pencil"}
TYPING = {"boat": "a sailing", "sun": "a lemon", "house": "a tent", "tree": "a lollipop", "fish": "a submarine"}


def draw(phone, picture):
    l, t, w, h = phone.canvas()
    s = min(w, h) * 0.96
    pal = phone.page.locator(".dpal button")
    last = None
    for color, pts in picture:
        if color != last:
            pal.nth(color).tap()
            last = color
        phone.stroke([(.5 + (x - .5) * s / w, .5 + (y - .5) * s / h) for x, y in pts], pause=0.004)


def st(tv, expr):
    return tv.evaluate("() => { const G = RisoApp.state(); return (%s); }" % expr)


def open_tv(browser, url=URL_EN, day=OFF_SEASON):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('PARTY_URL', %s);" % json.dumps(common.HUB))
    page.add_init_script(clock_script(day))
    page.add_init_script("window.RISO_TEST = %s;" % json.dumps(TIMES))
    page.goto(url)
    page.wait_for_function("() => window.RisoApp && TV.current()")
    wait(lambda: st(page, "RisoApp.hub().code") and page.query_selector(".hub-chip"), 10)
    page.wait_for_timeout(1500)
    return ctx, page


def save(page, name):
    page.wait_for_timeout(700)
    path = OUT / (name + ".png")
    page.screenshot(path=str(path))
    print("  " + str(path.relative_to(ROOT)))
    return path


def phone_collage(shots, out):
    """phone screenshots side by side on a dark background, 1920x1080"""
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


def play_turn(tv, phones):
    """one turn; returns True once a picture was drawn and photographed"""
    assert wait(lambda: st(tv, "G.turn && G.turn.phase") == "choose", 40), "choose phase"
    by_name = dict((p.name, p) for p in phones)
    a = by_name[st(tv, "G.P[G.turn.artist].name")]
    g = [p for p in phones if p is not a]
    assert wait(lambda: len(a.page.query_selector_all(".opts .btn")) == 3, 15), "three words on the artist's phone"
    choices = [b.inner_text().strip() for b in a.page.query_selector_all(".opts .btn")]
    drawable = [i for i, c in enumerate(choices) if c.lower() in PICTURES]
    idx = max(drawable, key=lambda i: len(PICTURES[choices[i].lower()])) if drawable else None   # the richest picture
    a.tap_option(idx or 0)
    assert wait(lambda: st(tv, "G.turn.phase") == "draw" and a.canvas(), 15), "drawing"
    word = st(tv, "G.turn.word").split("|")[0]
    assert wait(lambda: all(p.page.query_selector("#view input.input") for p in g), 15), "guessers get a text field"
    if idx is None:
        for p in g:
            p.guess(word)
        assert wait(lambda: st(tv, "G.turn && G.turn.phase") != "draw", 20), "everybody guessed"
        return False
    key = word.lower()
    draw(a, PICTURES[key])
    g[0].guess(WRONG.get(key, "A hat"))
    tv.wait_for_timeout(600)
    g[1].guess(word)
    assert wait(lambda: "got it" in tv.inner_text(".feed").lower(), 10), "feed: got it"
    assert wait(lambda: g[1].has("Got it! +"), 10), "guesser's phone: got it"
    g[2].page.fill("#view input.input", TYPING.get(key, "maybe a hat"))
    tv.wait_for_timeout(1200)
    save(tv, "02-play-en")
    tmp = Path(tempfile.mkdtemp(prefix="riso-docs-"))
    for p, n in ((a, "artist"), (g[2], "typing"), (g[1], "guessed")):
        p.page.wait_for_timeout(300)
        p.page.screenshot(path=str(tmp / (n + ".png")))
    phone_collage([tmp / "artist.png", tmp / "typing.png", tmp / "guessed.png"], OUT / "03-phone-en.png")
    return True


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    hub = common.start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            ctx, tv = open_tv(browser)
            assert "online" in tv.inner_text(".hub-chip"), tv.inner_text(".hub-chip")
            save(tv, "01-home-en")

            ok(tv, "mode-classic")
            assert wait(lambda: screen(tv) == "lobby", 10)
            code = wait(lambda: st(tv, "RisoApp.hub().code"))
            phones = [Phone(browser, code, n) for n in ["Amy", "Ben", "Cleo", "Dan"]]
            assert wait(lambda: len(tv.query_selector_all(".pchip")) == 4, 15), "four phones joined"
            ok(tv, "set")                       # everyday -> kids: simple things to draw
            assert "kids" in tv.inner_text("[data-id=set]").lower()
            for _ in range(3):                  # three rounds: enough turns for a simple picture to come up
                if "3" in tv.inner_text("[data-id=more]"):
                    break
                ok(tv, "more")
            tv.wait_for_timeout(500)
            ok(tv, "start")
            assert wait(lambda: screen(tv) == "play", 10)
            for _ in range(12):
                if play_turn(tv, phones):
                    break
                if screen(tv) != "play":
                    raise RuntimeError("the game ended before a simple picture came up")
            else:
                raise RuntimeError("no simple picture in 12 turns")
            for p in phones:
                p.close()
            ctx.close()

            ctx, tv = open_tv(browser, url=URL)
            save(tv, "04-home-ru")
            ctx.close()

            ctx, tv = open_tv(browser, day=IN_SEASON)
            save(tv, "05-festive-en")
            ctx.close()
            browser.close()
    finally:
        common.stop_hub(hub)

    Image.open(OUT / "02-play-en.png").convert("RGB").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    print("  docs/preview.png (from 02-play-en.png)")


if __name__ == "__main__":
    main()
