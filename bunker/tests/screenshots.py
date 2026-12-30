#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_ui.py`).

    python3 tests/screenshots.py
docs/screenshots/01-home-en.png  02-play-en.png  03-phone-en.png (1080x1920)  04-home-ru.png  05-polis-en.png
                 06-lobby-en.png 07-office-en.png 08-finale-en.png;  docs/preview.png (1280x720)
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "07-turn-speak.png", "02-play-en.png"),
    (EN, "p01-hand.png", "03-phone-en.png"),
    (RU, "u01-home.png", "04-home-ru.png"),
    (EN, "32-decree.png", "05-polis-en.png"),
    (EN, "02-lobby.png", "06-lobby-en.png"),
    (EN, "43-office-deal.png", "07-office-en.png"),
    (EN, "20-threat-result.png", "08-finale-en.png"),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    missing = []
    for d, src, dst in PICK:
        p = os.path.join(d, src)
        if not os.path.exists(p):
            missing.append(p)
            continue
        im = Image.open(p).convert("RGB")
        if dst.startswith("03-"):
            w, h = im.size
            im = im.resize((1080, int(h * 1080 / w)), Image.LANCZOS).crop((0, 0, 1080, 1920))
        im.save(os.path.join(OUT, dst), optimize=True)
        print("  ok  " + dst)
    prev = os.path.join(EN, "07-turn-speak.png")
    if os.path.exists(prev):
        Image.open(prev).convert("RGB").resize((1280, 720), Image.LANCZOS).save(os.path.join(ROOT, "docs", "preview.png"), optimize=True)
        print("  ok  preview.png")
    for m in missing:
        print("  missing " + m)
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
