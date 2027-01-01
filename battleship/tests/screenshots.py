#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`).

    python3 tests/screenshots.py
docs/screenshots/01-home-en.png  02-play-en.png (a hit late in the battle)  03-phone-en.png (1080 wide, aiming on the phone)
                 04-home-ru.png  05-lobby-en.png  06-place-en.png  07-sunk-en.png  08-final-en.png
                 09-phone-place-en.png  10-battle-ru.png  11-phone-fleet-ru.png  12-wrecks-en.png
                 13-phone-target-en.png;  docs/preview.png (1280x720)
With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "11c-late-hit.png", "02-play-en.png"),
    (EN, "p06-aim.png", "03-phone-en.png"),
    (RU, "01-home.png", "04-home-ru.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "04-place-ready.png", "06-place-en.png"),
    (EN, "11-sunk.png", "07-sunk-en.png"),
    (EN, "12-final.png", "08-final-en.png"),
    (EN, "p04-place-full.png", "09-phone-place-en.png"),
    (RU, "10-burning.png", "10-battle-ru.png"),
    (RU, "p07-under-fire.png", "11-phone-fleet-ru.png"),
    (EN, "11b-wrecks.png", "12-wrecks-en.png"),
    (EN, "p08-fire-again.png", "13-phone-target-en.png"),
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
    prev = os.path.join(EN, "11c-late-hit.png")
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
