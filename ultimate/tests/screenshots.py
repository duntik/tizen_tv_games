#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and the same for test_ui.py).

    python3 tests/screenshots.py [folder]
docs/screenshots/01-home-en.png  02-play-en.png (late in a game)  03-phone-en.png (1080 wide, aiming on the phone)
                 04-home-ru.png  05-lobby-en.png  06-board-won-en.png  07-win-en.png  08-final-en.png
                 09-phone-sent-en.png  10-game-ru.png  11-phone-undo-ru.png  12-computer-en.png  13-classic-en.png
                 14-phone-classic-en.png  15-lobby-nohub-en.png  16-infinite-en.png  17-phone-infinite-en.png
                 18-uinfinite-en.png  19-infinite-ru.png;  docs/preview.png (1280x720)
With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "06-midgame.png", "02-play-en.png"),
    (EN, "p03-aim.png", "03-phone-en.png"),
    (RU, "01-home.png", "04-home-ru.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "05-board-won.png", "06-board-won-en.png"),
    (EN, "07-win.png", "07-win-en.png"),
    (EN, "08-final.png", "08-final-en.png"),
    (EN, "p04-sent.png", "09-phone-sent-en.png"),
    (RU, "06-midgame.png", "10-game-ru.png"),
    (RU, "p05-undo-ask.png", "11-phone-undo-ru.png"),
    (EN, "10-ai-thinking.png", "12-computer-en.png"),
    (EN, "u10-classic-line.png", "13-classic-en.png"),
    (EN, "p08-classic-timer.png", "14-phone-classic-en.png"),
    (EN, "u06-lobby-nohub.png", "15-lobby-nohub-en.png"),
    (EN, "14-infinite.png", "16-infinite-en.png"),
    (EN, "p09-infinite-fade.png", "17-phone-infinite-en.png"),
    (EN, "u14-uinfinite.png", "18-uinfinite-en.png"),
    (RU, "14-infinite.png", "19-infinite-ru.png"),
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
    prev = os.path.join(EN, "06-midgame.png")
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
