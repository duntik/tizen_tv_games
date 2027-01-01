#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and `tests/test_ui.py`).

    python3 tests/screenshots.py [FOLDER]
docs/screenshots/01-home-en.png  02-turn-en.png  03-read-en.png  04-phone-en.png (1080 wide: the turn on the phone)
                 05-lobby-en.png  06-final-en.png  07-guess-en.png  08-folded-en.png  09-keyboard-en.png
                 10-rhyme-en.png  11-vword-en.png  12-turn-ru.png  13-genres-en.png  14-stories-en.png
                 15-phone-secret-en.png  16-phone-story-ru.png (the story page);
docs/preview.png (1280x720). With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "01-home.png", "01-home-en.png"),
    (EN, "04-turn.png", "02-turn-en.png"),
    (EN, "05-read.png", "03-read-en.png"),
    (EN, "p02-turn.png", "04-phone-en.png"),
    (EN, "02-lobby.png", "05-lobby-en.png"),
    (EN, "08-final.png", "06-final-en.png"),
    (EN, "14-guess-result.png", "07-guess-en.png"),
    (EN, "16-folded.png", "08-folded-en.png"),
    (EN, "17-keyboard.png", "09-keyboard-en.png"),
    (EN, "20-rhyme.png", "10-rhyme-en.png"),
    (EN, "07-vword.png", "11-vword-en.png"),
    (RU, "04-turn.png", "12-turn-ru.png"),
    (EN, "u08-genres.png", "13-genres-en.png"),
    (EN, "09-stories.png", "14-stories-en.png"),
    (EN, "p07-secret-intro.png", "15-phone-secret-en.png"),
    (RU, "p06-story-page.png", "16-phone-story-ru.png"),
]
PREVIEW = (EN, "04-turn.png")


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
