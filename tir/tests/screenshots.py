#!/usr/bin/env python3
"""The README pictures in docs/. Two parts:

  1. a short session of its own (a hub, the TV page, two phones that aim and shoot like test_party.py) that plays one
     round in each of the four scenes and takes the TV mid-round, in English and one scene in Russian:
     shots/<lang>/s-<scene>.png
  2. the pictures: those, plus screens the tests take (run `sh tests/run_all.sh` first) and the phone's aim view
     from party/tests/aim_test.py (party/shots/):

docs/screenshots/01-home-en.png  02-play-en.png (ducks)  03-phone-en.png  04-home-ru.png  05-lobby-en.png
                 06-intro-en.png 07-bottles-en.png 08-tin-en.png 09-clay-ru.png 10-round-over-en.png 11-final-en.png
                 12-phone-gyro-en.png 13-phone-calibrate-en.png;  docs/preview.png (1280x720)

    python3 tests/screenshots.py [folder]      (with a folder the pictures are copied there too)
"""
import json, os, re, shutil, subprocess, sys, tempfile, time
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FAMILY = os.path.dirname(ROOT)
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
PARTY_SHOTS = os.path.join(FAMILY, "party", "shots")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "s-ducks.png", "02-play-en.png"),
    (EN, "p03-round.png", "03-phone-en.png"),
    (RU, "01-home.png", "04-home-ru.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "03-intro.png", "06-intro-en.png"),
    (EN, "s-bottles.png", "07-bottles-en.png"),
    (EN, "s-tin.png", "08-tin-en.png"),
    (RU, "s-clay.png", "09-clay-ru.png"),
    (EN, "06-round-over.png", "10-round-over-en.png"),
    (EN, "10-final-evening.png", "11-final-en.png"),
    (PARTY_SHOTS, "a5-aim-gyro.png", "12-phone-gyro-en.png"),
    (PARTY_SHOTS, "a4-aim-calibrate.png", "13-phone-calibrate-en.png"),
]
PHONES = ("p03-round.png", "a5-aim-gyro.png", "a4-aim-calibrate.png")


def session(lang, scenes):
    """play a round of each scene in `scenes` and take the TV mid-round"""
    os.environ["TEST_LANG"] = lang
    os.environ["TIR_PORT"] = "8998" if lang == "en" else "8999"
    sys.path.insert(0, HERE)
    import importlib
    import common
    importlib.reload(common)
    from playwright.sync_api import sync_playwright
    engine = open(os.path.join(ROOT, "src", "engine.js"), encoding="utf-8").read()
    names = ["Anna", "Ben"] if lang == "en" else ["Аня", "Борис"]
    tmp = tempfile.mkdtemp(prefix="tir-shots-")
    hub = common.start_hub(tmp)
    shoot_js = open(os.path.join(HERE, "test_party.py"), encoding="utf-8").read().split('SHOOT_JS = """')[1].split('"""')[0]
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            tvc = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tvc.add_init_script("localStorage.setItem('tv.tir.cfg', %s);" % json.dumps(json.dumps({"rounds": 4, "secs": 45, "reload": True, "remote": False, "pad": False})))
            tv = tvc.new_page()
            tv.goto("%s/index.html?%shub=%s" % (common.serve_static(os.path.join(ROOT, "src")), common.LANGQ, common.HUB))
            common.wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
            tv.keyboard.press("Enter")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "lobby")
            code = common.wait(lambda: tv.evaluate("() => Tr.party.state() && Tr.party.state().code"))
            phones = []
            for n in names:
                p = b.new_context(**pw.devices["iPhone 13"]).new_page()
                p.goto("%s/?r=%s" % (common.HUB, code)); p.add_script_tag(content=engine)
                p.fill("#name", n); p.tap("#go"); phones.append(p)
            common.wait(lambda: tv.evaluate("() => Object.keys(Tr.party.state().players).length") == 2)
            time.sleep(1)
            tv.evaluate("() => Tr.party.start() && TV.go('game')")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "game")
            first = tv.evaluate("() => Tr.party.state().E.scenes[0]")
            order = [first] + [s for s in scenes if s != first] + [s for s in ["ducks", "clay", "bottles", "tin"] if s != first and s not in scenes]
            tv.evaluate("(o) => { Tr.party.state().E.scenes = o; }", order[:4])
            for k, sc in enumerate(order[:4]):
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "intro", 10)
                tv.evaluate("() => Tr.party.next()")
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "round", 5)
                if sc not in scenes:
                    tv.evaluate("() => Tr.party.state().clock.el = 60000")
                    common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "rend", 5)
                    tv.evaluate("() => Tr.party.next()")
                    continue
                time.sleep(9)
                taken = False
                for i in range(14):
                    p = phones[i % 2]
                    info = tv.evaluate("""() => { const E = Tr.party.state().E, rt = Tr.party.roundTime();
                      const live = E.targets.filter(t => !t.hit && !Tir.KIND[t.kind].pen && t.t0 + 250 < rt && t.t1 > rt + 900 && (t.p !== 'shelf' || (Tir.pos(t, rt) || {}).sc === 1) && (Tir.pos(t, rt + 200) || {}).x > 200 && (Tir.pos(t, rt + 200) || {}).x < 800 && (Tir.pos(t, rt + 200) || {}).y > 160);
                      return {tg: live[0] || null, rt: rt, wall: Date.now(), steps: 6, adj: 8}; }""")
                    if not info["tg"]:
                        time.sleep(0.3)
                        continue
                    p.evaluate(shoot_js, info)
                    time.sleep(0.35 if i < 9 else 0.18)
                    if i >= 9 and tv.evaluate("() => TV.current().root.querySelectorAll('.tr-pop').length") >= 1:
                        tv.screenshot(path=os.path.join(ROOT, "shots", lang, "s-" + sc + ".png"))
                        taken = True
                        break
                if not taken:
                    tv.screenshot(path=os.path.join(ROOT, "shots", lang, "s-" + sc + ".png"))
                print("  shot  %s/s-%s.png" % (lang, sc))
                tv.evaluate("() => Tr.party.state().clock.el = 60000")
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "rend", 5)
                if k < 3:
                    tv.evaluate("() => Tr.party.next()")
            b.close()
    finally:
        common.stop_hub(hub)


def main():
    extra = sys.argv[1] if len(sys.argv) > 1 else None
    session("en", ["ducks", "bottles", "tin"])
    session("ru", ["clay"])
    os.makedirs(OUT, exist_ok=True)
    if extra:
        os.makedirs(extra, exist_ok=True)
    missing = []
    for d, src, dst in PICK:
        p = os.path.join(d, src)
        if not os.path.exists(p):
            missing.append(p)
            continue
        im = Image.open(p).convert("RGB")
        if src in PHONES or src.startswith("p"):
            w, h = im.size
            im = im.resize((1080, int(h * 1080 / w)), Image.LANCZOS)
            if im.size[1] > 1920:
                im = im.crop((0, 0, 1080, 1920))
        im.save(os.path.join(OUT, dst), optimize=True)
        if extra:
            shutil.copy(os.path.join(OUT, dst), os.path.join(extra, dst))
        print("  ok  " + dst)
    prev = os.path.join(EN, "s-ducks.png")
    if os.path.exists(prev):
        Image.open(prev).convert("RGB").resize((1280, 720), Image.LANCZOS).save(os.path.join(ROOT, "docs", "preview.png"), optimize=True)
        if extra:
            shutil.copy(os.path.join(ROOT, "docs", "preview.png"), os.path.join(extra, "preview.png"))
        print("  ok  preview.png")
    for m in missing:
        print("  missing " + m)
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
