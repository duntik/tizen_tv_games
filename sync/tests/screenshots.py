#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and `tests/test_ui.py`).

    python3 tests/screenshots.py [FOLDER]
docs/screenshots/01-home-en.png  02-play-en.png (a reveal with a typo group)  03-phone-en.png (1080 wide, the text
                 field)  04-home-ru.png  05-lobby-en.png  06-input-en.png  07-perfect-en.png  08-merge-en.png
                 09-final-en.png  10-pair-en.png  11-keyboard-en.png  12-chain-en.png  13-hint-ru.png
                 14-reveal-ru.png  15-cats-en.png  16-phone-vote-en.png  17-phone-result-ru.png;
docs/preview.png (1280x720). With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "10-typo.png", "02-play-en.png"),
    (EN, "p02-input.png", "03-phone-en.png"),
    (RU, "01-home.png", "04-home-ru.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "04-input.png", "06-input-en.png"),
    (EN, "09-perfect.png", "07-perfect-en.png"),
    (EN, "08-suggest.png", "08-merge-en.png"),
    (EN, "11-final.png", "09-final-en.png"),
    (EN, "12-pair.png", "10-pair-en.png"),
    (EN, "14-keyboard.png", "11-keyboard-en.png"),
    (EN, "15-chain.png", "12-chain-en.png"),
    (RU, "17-hint-miss.png", "13-hint-ru.png"),
    (RU, "06-reveal.png", "14-reveal-ru.png"),
    (EN, "u08-cats.png", "15-cats-en.png"),
    (EN, "p06-vote.png", "16-phone-vote-en.png"),
    (RU, "p04-result.png", "17-phone-result-ru.png"),
]
PREVIEW = (EN, "09-perfect.png")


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
    prev = os.path.join(*PREVIEW)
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
