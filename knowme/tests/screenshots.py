#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and the same for test_ui.py).

    python3 tests/screenshots.py [folder]
docs/screenshots/01-home-en.png  02-reveal-en.png  03-phone-accept-en.png (1080 wide)  04-home-ru.png  05-lobby-en.png
                 06-accepted-en.png  07-pair-en.png  08-pair-final-en.png  09-who-en.png  10-who-reveal-en.png
                 11-scale-en.png  12-final-en.png  13-input-ru.png  14-reveal-ru.png  15-phone-hero-ru.png
                 16-phone-scale-en.png  17-phone-pair-en.png  18-cats-en.png  19-remote-en.png  20-phone-options-ru.png;
                 docs/preview.png (1280x720)
With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "06-reveal.png", "02-reveal-en.png"),
    (EN, "p05-accept.png", "03-phone-accept-en.png"),
    (RU, "01-home.png", "04-home-ru.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "07-accepted.png", "06-accepted-en.png"),
    (EN, "12-pair-reveal.png", "07-pair-en.png"),
    (EN, "13-pair-final.png", "08-pair-final-en.png"),
    (EN, "15-who-cards.png", "09-who-en.png"),
    (EN, "16-who-reveal.png", "10-who-reveal-en.png"),
    (EN, "17-scale.png", "11-scale-en.png"),
    (EN, "09-final.png", "12-final-en.png"),
    (RU, "04-input.png", "13-input-ru.png"),
    (RU, "06-reveal.png", "14-reveal-ru.png"),
    (RU, "p02-hero-input.png", "15-phone-hero-ru.png"),
    (EN, "p13-scale.png", "16-phone-scale-en.png"),
    (EN, "p09-pair-step2.png", "17-phone-pair-en.png"),
    (EN, "u07-cats.png", "18-cats-en.png"),
    (EN, "14-remote-keyboard.png", "19-remote-en.png"),
    (RU, "p07-options.png", "20-phone-options-ru.png"),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    extra = sys.argv[1] if len(sys.argv) > 1 else None
    if extra:
        os.makedirs(extra, exist_ok=True)
    missing = []
    for d, src, dst in PICK:
        p = os.path.join(d, src)
        if not os.path.exists(p):
            missing.append(p)
            continue
        im = Image.open(p).convert("RGB")
        if src.startswith("p"):
            w, h = im.size
            im = im.resize((1080, int(h * 1080 / w)), Image.LANCZOS)
            if im.size[1] > 1920:
                im = im.crop((0, 0, 1080, 1920))
        im.save(os.path.join(OUT, dst), optimize=True)
        if extra:
            shutil.copy(os.path.join(OUT, dst), os.path.join(extra, dst))
        print("  ok  " + dst)
    prev = os.path.join(EN, "06-reveal.png")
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
