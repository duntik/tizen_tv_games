#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080, phone 1080x1920) and
docs/preview.png (1280x720). Not a test: it drives the real game like the tests do and saves what it sees.

    python3 tests/docs_shots.py

Uses its own hub port (8945), so it can run next to the test suite. Only the bundled questions are used
(the hub has no packs built), so every question on the pictures is one of the game's own.
"""
import os, shutil, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
C.PORT = 8945
C.HUB = "http://127.0.0.1:8945"
from common import ROOT, SRC, start_hub, stop_hub, wait, fid, goto_id, press, screen
from playwright.sync_api import sync_playwright
from test_newyear import FAKE_DATE
from PIL import Image

OUT = os.path.join(ROOT, "docs", "screenshots")
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
NAMES = ["Emma", "Oliver", "Grace"]


def tv_page(browser, iso):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script(FAKE_DATE % iso)
    return ctx, ctx.new_page()


def save(page, name, pause=900):
    page.wait_for_timeout(pause)
    page.screenshot(path=os.path.join(OUT, name))
    print("  saved", os.path.join(OUT, name))


def home(browser, name, iso, lang=""):
    ctx, tv = tv_page(browser, iso)
    tv.goto("file://" + SRC + "?hub=" + C.HUB + lang)
    wait(lambda: fid(tv) == "phones", 15)
    save(tv, name, 1500)
    ctx.close()


def phase(tv):
    return tv.evaluate("Quiz.party._show && Quiz.party._show.s ? Quiz.party._show.s.phase : null")


def game(b, lang, l, names):
    """A short game of three questions with three phones; saves the screens named in `names`."""
    ctx, tv = tv_page(b, "2026-10-10T19:30:00")
    tv.goto("file://" + SRC + "?hub=" + C.HUB + lang)
    assert wait(lambda: fid(tv) == "phones", 15)
    press(tv, "Enter")
    assert wait(lambda: screen(tv) == "lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
    phones = []
    for n in (NAMES if l == "en" else ["Аня", "Борис", "Вика"]):
        p = b.new_context(**PHONE).new_page()
        p.goto("%s/?r=%s&l=%s" % (C.HUB, code, l))
        p.fill("#name", n)
        p.tap("#go")
        phones.append(p)
    assert wait(lambda: tv.locator(".qz-player").count() == 3)
    if "cats" in names:
        assert goto_id(tv, "cats"); press(tv, "Enter"); assert wait(lambda: screen(tv) == "cats")
        for c in ("c-heroes", "c-space", "c-cartoons"):
            goto_id(tv, c); press(tv, "Enter")
        goto_id(tv, "c-cartoons")
        save(tv, names["cats"], 600)
        tv.evaluate("Quiz.cfg.cats.length = 0; Quiz.saveCfg()")
        press(tv, "Escape"); assert wait(lambda: screen(tv) == "lobby")
    tv.evaluate("Quiz.testKinds = ['choice', 'choice', 'choice']")
    tv.evaluate("""() => { Quiz.testPlan = function (plan) { var P = Quiz.pool.choice, want = ['heroes', 'space', 'cartoons'], k, i;
      for (k = 0; k < plan.length; k++) { for (i = 0; i < P.length; i++) { if (P[i].category === want[k] && P[i].own && P[i].text.length < 70) { plan[k].q = Quiz.prepare(P[i]); break; } } } }; }""")
    assert goto_id(tv, "start")
    press(tv, "Enter")
    assert wait(lambda: screen(tv) == "show")
    A, B, Cc = phones
    for qi in range(3):
        assert wait(lambda: phase(tv) == "intro", 15)
        press(tv, "Enter")
        assert wait(lambda: phase(tv) == "read")
        press(tv, "Enter")
        assert wait(lambda: phase(tv) == "answer")
        assert wait(lambda: A.locator(".opts .btn:not(:disabled)").count() == 4)
        right = tv.evaluate("Quiz.party._show.s.q.right")
        if qi == 0 and "phone" in names:
            save(A, names["phone"], 500)
        A.locator(".opts .btn").nth(right).tap()
        time.sleep(0.6)
        B.locator(".opts .btn").nth(right if qi != 1 else (right + 1) % 4).tap()
        time.sleep(0.6)
        if qi == 0 and "answer" in names:
            save(tv, names["answer"], 300)
        Cc.locator(".opts .btn").nth((right + 2) % 4 if qi != 2 else right).tap()
        assert wait(lambda: phase(tv) == "reveal", 10)
        if qi == 1 and "reveal" in names:
            save(tv, names["reveal"], 1300)
            if "phone_reveal" in names:
                save(B, names["phone_reveal"], 100)
        press(tv, "Enter")
        assert wait(lambda: phase(tv) == "scores", 10)
        if qi == 1 and "scores" in names:
            save(tv, names["scores"], 2200)
        press(tv, "Enter")
    if "final" in names:
        assert wait(lambda: screen(tv) == "final", 15)
        save(tv, names["final"], 4200)
    ctx.close()


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="quiz-docs-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            home(b, "01-home-en.png", "2026-10-10T19:30:00")
            home(b, "04-home-ru.png", "2026-10-10T19:30:00", "&lang=ru")
            home(b, "05-festive-en.png", "2026-12-20T19:30:00")

            game(b, "", "en", {"answer": "02-play-en.png", "phone": "03-phone-en.png", "reveal": "06-reveal-en.png",
                               "cats": "07-categories-en.png", "scores": "08-scores-en.png", "final": "09-final-en.png",
                               "phone_reveal": "11-phone-reveal-en.png"})
            game(b, "&lang=ru", "ru", {"reveal": "10-reveal-ru.png"})
            b.close()
    finally:
        stop_hub(hub)

    img = Image.open(os.path.join(OUT, "01-home-en.png")).convert("RGB").resize((1280, 720), Image.LANCZOS)
    img.save(os.path.join(ROOT, "docs", "preview.png"), optimize=True)
    print("  saved", os.path.join(ROOT, "docs", "preview.png"))
    copy = os.environ.get("QUIZ_SHOTS_COPY")          # a folder to copy the pictures to (for looking at them on the TV side)
    if copy:
        os.makedirs(copy, exist_ok=True)
        for f in sorted(os.listdir(OUT)) + ["../preview.png"]:
            shutil.copyfile(os.path.join(OUT, f), os.path.join(copy, os.path.basename(f)))
        print("  copied to", copy)


if __name__ == "__main__":
    main()
