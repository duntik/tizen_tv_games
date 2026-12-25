#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080) and docs/preview.png (1280x720).

Plays the real game: a hub on 127.0.0.1:8966 (temporary state), the TV page from file:// driven with the keyboard,
phones with English names.

    python3 tests/docs_shots.py
"""
import base64, os, sys, tempfile, time
from pathlib import Path
os.environ["GAME_LANG"] = "en"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import common
from common import IN_SEASON, OFF_SEASON, ROOT, ok, screen, stop_hub
from playwright.sync_api import sync_playwright

common.PORT = 8966
common.HUB = HUB = "http://127.0.0.1:8966"
DOCS = ROOT / "docs"
OUT = DOCS / "screenshots"
INDEX = (ROOT / "src" / "index.html").as_uri()
NAMES = ["Emma", "Jack", "Olivia", "Noah"]
FAMILY = ["Mum", "Dad", "Adam"]
PHONE = {"viewport": {"width": 360, "height": 640}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}


def wait(fn, timeout=10.0, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(step)
    return False


def app(tv, expr):
    return tv.evaluate("() => { const G = WhoApp.state(); return (%s); }" % expr)


def tv_page(browser, day, lang="en"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (HUB, day))
    p = ctx.new_page()
    p.goto(INDEX + ("?lang=ru" if lang == "ru" else ""))
    wait(lambda: p.evaluate("() => WhoApp.hub().usable"))
    p.wait_for_timeout(600)
    return p


def join_all(browser, tv, names):
    code = tv.evaluate("() => WhoApp.hub().code")
    phones = []
    for n in names:
        p = browser.new_context(**PHONE).new_page()
        p.goto("%s/?r=%s&l=en" % (HUB, code))
        p.fill("#name", n)
        p.tap("#go")
        phones.append(p)
    wait(lambda: tv.locator(".pl").count() == len(names))
    return phones


def start(tv):
    tv.evaluate("() => WhoApp.setShowLead(2)")
    ok(tv, "start")
    wait(lambda: screen(tv) == "game")


def phone_shot(p, name):
    path = os.path.join(tempfile.mkdtemp(prefix="whoami-docs-"), name)
    p.wait_for_timeout(400)
    p.screenshot(path=path)
    return path


def save(page, name, pause=500):
    page.wait_for_timeout(pause)
    path = OUT / name
    page.screenshot(path=str(path))
    print("  " + str(path.relative_to(ROOT)))
    return path


def compose(browser, shots, labels, out, bg="#0a0b10", ink="#eef3c8"):
    """phone screenshots side by side on a 1920x1080 canvas"""
    imgs = "".join('<figure><img src="data:image/png;base64,%s"><figcaption>%s</figcaption></figure>'
                   % (base64.b64encode(open(s, "rb").read()).decode(), l) for s, l in zip(shots, labels))
    html = """<html><body style="margin:0;width:1920px;height:1080px;background:%s;display:flex;align-items:center;
      justify-content:center;gap:120px;font:600 34px 'Liberation Sans',Arial,sans-serif;color:%s">
      <style>figure{margin:0;text-align:center} img{height:860px;border-radius:44px;display:block;
      box-shadow:0 0 0 10px #26272e} figcaption{margin-top:34px;letter-spacing:.04em}</style>%s</body></html>""" % (bg, ink, imgs)
    p = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1).new_page()
    p.set_content(html)
    p.wait_for_timeout(300)
    p.screenshot(path=str(OUT / out))
    print("  " + str((OUT / out).relative_to(ROOT)))
    p.context.close()


def preview(browser, src):
    p = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1).new_page()
    p.set_content('<html><body style="margin:0"><img style="width:1280px;height:720px;display:block" src="data:image/png;base64,%s"></body></html>'
                  % base64.b64encode(open(src, "rb").read()).decode())
    p.wait_for_timeout(200)
    p.screenshot(path=str(DOCS / "preview.png"))
    print("  docs/preview.png")
    p.context.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    hub = common.start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            # 01 home (English, out of season)
            tv = tv_page(browser, OFF_SEASON)
            home = save(tv, "01-home-en.png")
            # 02 a classic round with four players, 03 the forehead card and another player's phone
            ok(tv, "mode-classic")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, NAMES)
            start(tv)
            wait(lambda: phones[0].locator(".cardbox .word").count() == 1, 15)
            card = phone_shot(phones[0], "card.png")
            wait(lambda: app(tv, "G.phase") == "play", 30)
            wait(lambda: "Yes" in phones[1].inner_text("#app"))
            play = save(tv, "02-play-en.png", 800)
            other = phone_shot(phones[1], "other.png")
            compose(browser, [card, other], ["Held to your forehead", "Everyone else answers"], "03-phone-en.png")
            tv.context.close()
            for p in phones:
                p.context.close()
            # 04 home in Russian
            tv = tv_page(browser, OFF_SEASON, "ru")
            save(tv, "04-home-ru.png")
            tv.context.close()
            # 05 a festive game (Christmas set, snow)
            tv = tv_page(browser, IN_SEASON)
            ok(tv, "mode-ny")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, FAMILY)
            for _ in range(3):
                ok(tv, "opt-showSec")        # 10 -> 15 -> 20 -> 5 s
            start(tv)
            wait(lambda: app(tv, "G.phase") == "play", 30)
            save(tv, "05-festive-en.png", 1200)
            tv.context.close()
            for p in phones:
                p.context.close()
            preview(browser, home)
            browser.close()
    finally:
        stop_hub(hub)


if __name__ == "__main__":
    main()
