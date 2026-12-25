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
RED = ["Emma", "Jack", "Olivia"]
BLUE = ["Noah", "Mia", "Leo"]
FAMILY = ["Mum", "Dad", "Adam", "Grandma"]
CLUES = ["universe", "winter", "city", "music", "holiday", "road", "science", "sport", "kitchen", "history", "warmth",
         "childhood", "sky", "work", "nature", "weather", "family", "travel", "summer", "autumn"]
PHONE = {"viewport": {"width": 360, "height": 640}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}


def tv_page(browser, day, lang="en"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.CN_TODAY = '%s';" % day)
    p = ctx.new_page()
    p.goto(INDEX + ("?lang=ru&" if lang == "ru" else "?") + "hub=" + HUB)
    wait(lambda: p.evaluate("CN.source") == "hub")
    wait(lambda: p.evaluate("TV.current().name") == "home")
    p.wait_for_timeout(1000)
    return p


def join_all(browser, tv, names):
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".cn-code").strip()))
    phones = {}
    for n in names:
        p = browser.new_context(**PHONE).new_page()
        p.goto("%s/?r=%s&l=en" % (HUB, code))
        p.fill("#name", n)
        p.tap("#go")
        phones[n] = p
    wait(lambda: tv.locator(".cn-player").count() == len(names))
    return phones


def btn(p, text):
    return p.locator(".opts .btn:not(:disabled)", has_text=text)


def tap(p, text):
    wait(lambda: btn(p, text).count() > 0)
    btn(p, text).first.tap()
    p.wait_for_timeout(250)


def G(tv):
    return tv.evaluate("CN.party.state()")


def name_of(tv, pid):
    return G(tv)["players"][pid]["name"]


def phone_shot(p, name):
    path = os.path.join(tempfile.mkdtemp(prefix="cn-docs-"), name)
    p.wait_for_timeout(500)
    p.screenshot(path=path)
    return path


def save(page, name, pause=600):
    page.wait_for_timeout(pause)
    path = os.path.join(OUT, name)
    page.screenshot(path=path)
    print("  " + os.path.relpath(path, common.ROOT))
    return path


def compose(browser, shots, labels, out, bg="#0b1020", ink="#f1e7cf"):
    """phone screenshots side by side on a 1920x1080 canvas"""
    imgs = "".join('<figure><img src="data:image/png;base64,%s"><figcaption>%s</figcaption></figure>'
                   % (base64.b64encode(open(s, "rb").read()).decode(), l) for s, l in zip(shots, labels))
    html = """<html><body style="margin:0;width:1920px;height:1080px;background:%s;display:flex;align-items:center;
      justify-content:center;gap:120px;font:600 34px 'Liberation Sans',Arial,sans-serif;color:%s">
      <style>figure{margin:0;text-align:center} img{height:860px;border-radius:44px;display:block;
      box-shadow:0 0 0 10px #252b40} figcaption{margin-top:34px;letter-spacing:.04em}</style>%s</body></html>""" % (bg, ink, imgs)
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


def open_with_remote(tv, idx):
    """the host opens a card with the remote: focus it, OK, confirm"""
    goto_id(tv, "c%d" % idx)
    press(tv, "Enter")
    wait(lambda: tv.evaluate("TV.dialogOpen()"))
    press(tv, "Enter")
    wait(lambda: G(tv)["R"]["open"][idx])
    wait(lambda: not tv.evaluate("TV.dialogOpen()"), 3)


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="cn-docs-")
    make_pack(tmp)
    hub = common.start_hub(tmp)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            # 01 home (English, out of season)
            tv = tv_page(browser, "2026-06-15")
            save(tv, "01-home-en.png")
            # 02 a round: the captain's clue, two words opened; 03 the captain's key and a guesser's words
            press(tv, "Enter")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, RED + BLUE)
            for n in RED:
                tap(phones[n], "Red")
            for n in BLUE:
                tap(phones[n], "Blue")
            tap(phones[RED[0]], "I want to be captain")
            tap(phones[BLUE[0]], "I want to be captain")
            wait(lambda: G(tv)["caps"].get("r") and G(tv)["caps"].get("b"))
            goto_id(tv, "start")
            press(tv, "Enter")
            wait(lambda: screen(tv) == "game")
            g = G(tv)
            team = g["R"]["turn"]
            cap = phones[name_of(tv, g["caps"][team])]
            guesser = phones[[p["name"] for i, p in g["players"].items() if p["team"] == team and i != g["caps"][team]][0]]
            clue = tv.evaluate("""(cands) => { const vis = CN.visibleWords(CN.party.state().R);
                for (const c of cands) { if (CN.checkClue(c, vis).ok) return c; } return null; }""", CLUES)
            wait(lambda: cap.locator("#view input.input:not(:disabled)").count() == 1)
            cap.fill("#view input.input", clue + " 2")
            cap.locator("#view form button.btn.primary").tap()
            wait(lambda: G(tv)["R"]["phase"] == "guess")
            key = G(tv)["R"]["key"]
            own = [i for i in range(25) if key[i] == team][:2]
            open_with_remote(tv, own[0])
            wait(lambda: "End the turn" in guesser.inner_text("#view"))
            words = phone_shot(guesser, "words.png")
            keyshot = phone_shot(cap, "key.png")
            open_with_remote(tv, own[1])
            goto_id(tv, "pause")
            play = save(tv, "02-play-en.png", 900)
            compose(browser, [keyshot, words], ["The captain sees the key", "The team picks a word"], "03-phone-en.png")
            tv.context.close()
            for p in phones.values():
                p.context.close()
            # 04 home in Russian
            tv = tv_page(browser, "2026-06-15", "ru")
            save(tv, "04-home-ru.png")
            tv.context.close()
            # 05 a festive board (Christmas words, snow)
            tv = tv_page(browser, "2026-12-24")
            goto_id(tv, "fest")
            press(tv, "Enter")
            wait(lambda: screen(tv) == "lobby")
            phones = join_all(browser, tv, FAMILY)
            goto_id(tv, "random")
            press(tv, "Enter")
            goto_id(tv, "start")
            press(tv, "Enter")
            wait(lambda: screen(tv) == "game")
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
