#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080) and docs/preview.png (1280x720).

Plays the real game: a hub on 127.0.0.1:8966 (temporary state), the TV page from file:// driven with the keyboard,
phones with English names.

    python3 tests/docs_shots.py
"""
import base64, os, sys, tempfile
os.environ["GAME_LANG"] = "en"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common
from common import goto_id, make_pack, press, screen, stop_hub, wait
from playwright.sync_api import sync_playwright

common.PORT = 8966
common.HUB = HUB = "http://127.0.0.1:8966"
DOCS = os.path.join(common.ROOT, "docs")
OUT = os.path.join(DOCS, "screenshots")
INDEX = "file://" + os.path.join(common.ROOT, "src", "index.html")
NAMES = ["Emma", "Jack", "Olivia", "Noah", "Mia"]
FAMILY = ["Mum", "Dad", "Adam"]
PHONE = {"viewport": {"width": 360, "height": 640}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}


def tv_page(browser, day, lang="en"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.SPY_TODAY = '%s';" % day)
    p = ctx.new_page()
    p.goto(INDEX + ("?lang=ru&" if lang == "ru" else "?") + "hub=" + HUB)
    wait(lambda: p.evaluate("Spy.source") == "hub")
    wait(lambda: "sp-hubchip" in p.content() and p.evaluate("TV.current().name") == "home")
    p.wait_for_timeout(600)
    return p


def join_all(browser, tv, names):
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".sp-code").strip()))
    phones = {}
    for n in names:
        p = browser.new_context(**PHONE).new_page()
        p.goto("%s/?r=%s&l=en" % (HUB, code))
        p.fill("#name", n)
        p.tap("#go")
        phones[n] = p
    wait(lambda: tv.locator(".sp-player").count() == len(names))
    return phones


def show_card(p):
    p.locator(".opts .btn").first.tap()
    wait(lambda: p.locator(".word").count() == 1)
    p.wait_for_timeout(400)
    path = os.path.join(tempfile.mkdtemp(prefix="spy-docs-"), "phone.png")
    p.screenshot(path=path)
    return path


def save(page, name, pause=500):
    page.wait_for_timeout(pause)
    path = os.path.join(OUT, name)
    page.screenshot(path=path)
    print("  " + os.path.relpath(path, common.ROOT))
    return path


def compose(browser, shots, labels, out, bg="#0b0b0d", ink="#e9dfc6"):
    """phone screenshots side by side on a 1920x1080 canvas"""
    imgs = "".join('<figure><img src="data:image/png;base64,%s"><figcaption>%s</figcaption></figure>'
                   % (base64.b64encode(open(s, "rb").read()).decode(), l) for s, l in zip(shots, labels))
    html = """<html><body style="margin:0;width:1920px;height:1080px;background:%s;display:flex;align-items:center;
      justify-content:center;gap:120px;font:600 34px 'Liberation Sans',Arial,sans-serif;color:%s">
      <style>figure{margin:0;text-align:center} img{height:860px;border-radius:44px;display:block;
      box-shadow:0 0 0 10px #26262b} figcaption{margin-top:34px;letter-spacing:.04em}</style>%s</body></html>""" % (bg, ink, imgs)
    p = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1).new_page()
    p.set_content(html)
    p.wait_for_timeout(300)
    p.screenshot(path=os.path.join(OUT, out))
    print("  " + os.path.relpath(os.path.join(OUT, out), common.ROOT))
    p.context.close()


def preview(browser, src):
    p = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1).new_page()
    p.set_content('<html><body style="margin:0"><img style="width:1280px;height:720px;display:block" src="data:image/png;base64,%s"></body></html>'
                  % base64.b64encode(open(src, "rb").read()).decode())
    p.wait_for_timeout(200)
    p.screenshot(path=os.path.join(DOCS, "preview.png"))
    print("  docs/preview.png")
    p.context.close()


def start_round(tv):
    goto_id(tv, "start")
    press(tv, "Enter")
    wait(lambda: screen(tv) == "round" and tv.evaluate("Spy.party.state().phase") == "round", 10)


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="spy-docs-")
    make_pack(tmp)
    hub = common.start_hub(tmp)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            # 01 home (English, out of season)
            tv = tv_page(browser, "2026-06-15")
            home = save(tv, "01-home-en.png")
            # 02 a round with five players, 03 two phones: a player's card and the spy's card
            press(tv, "Enter")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, NAMES)
            start_round(tv)
            play = save(tv, "02-play-en.png", 900)
            g = tv.evaluate("Spy.party.state()")
            spy = [p["name"] for k, p in g["players"].items() if k in g["R"]["spies"]][0]
            civ = [n for n in NAMES if n != spy][0]
            compose(browser, [show_card(phones[civ]), show_card(phones[spy])],
                    ["A player sees the place and a role", "The spy sees only this"], "03-phone-en.png")
            tv.context.close()
            for p in phones.values():
                p.context.close()
            # 04 home in Russian
            tv = tv_page(browser, "2026-06-15", "ru")
            save(tv, "04-home-ru.png")
            tv.context.close()
            # 05 the festive round (Christmas set, snow)
            tv = tv_page(browser, "2026-12-28")
            goto_id(tv, "fest")
            press(tv, "Enter")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, FAMILY)
            start_round(tv)
            save(tv, "05-festive-en.png", 1200)
            tv.context.close()
            for p in phones.values():
                p.context.close()
            preview(browser, play)
            browser.close()
    finally:
        stop_hub(hub)


if __name__ == "__main__":
    main()
