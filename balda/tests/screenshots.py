#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and the same for test_ui.py).

    python3 tests/screenshots.py [folder]
docs/screenshots/01-home-en.png  02-play-en.png  03-phone-en.png (1080 wide, a word slid on the phone)  04-home-ru.png
                 05-lobby-en.png  06-phone-keyboard-en.png  07-phone-refused-ru.png  08-vote-en.png  09-phone-vote-ru.png
                 10-picker-ru.png  11-remote-word-ru.png  12-hint-en.png  13-seven-en.png  14-final-en.png
                 15-game-ru.png  16-phone-hint-en.png;  docs/preview.png (1280x720)
With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "u01-home.png", "01-home-en.png"),
    (EN, "u18-midgame.png", "02-play-en.png"),
    (EN, "p15-phone-midgame.png", "03-phone-en.png"),
    (RU, "u01-home.png", "04-home-ru.png"),
    (EN, "p01-lobby.png", "05-lobby-en.png"),
    (EN, "p04-phone-keyboard.png", "06-phone-keyboard-en.png"),
    (RU, "p07-phone-refused.png", "07-phone-refused-ru.png"),
    (EN, "p09-tv-vote.png", "08-vote-en.png"),
    (RU, "p08-phone-vote.png", "09-phone-vote-ru.png"),
    (RU, "u09-picker.png", "10-picker-ru.png"),
    (RU, "u10-traced.png", "11-remote-word-ru.png"),
    (EN, "u14-hint.png", "12-hint-en.png"),
    (EN, "u17-seven.png", "13-seven-en.png"),
    (EN, "p10-final.png", "14-final-en.png"),
    (RU, "u18-midgame.png", "15-game-ru.png"),
    (EN, "p12-phone-hint.png", "16-phone-hint-en.png"),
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
    prev = os.path.join(EN, "u18-midgame.png")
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
