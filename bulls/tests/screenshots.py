#!/usr/bin/env python3
"""Make the README pictures in docs/ from the screenshots the tests take (run them first, in both languages:
`TEST_LANG=en python3 tests/test_party.py`, `TEST_LANG=ru python3 tests/test_party.py`, and the same for test_ui.py).

    python3 tests/screenshots.py [folder]
docs/screenshots/01-home-en.png  02-play-en.png  03-phone-en.png (1080 wide)  04-home-ru.png  05-lobby-en.png
                 06-phone-notepad-en.png  07-phone-set-ru.png  08-cracked-en.png  09-final-en.png  10-set-remote-ru.png
                 11-words-ru.png  12-colors-en.png  13-four-en.png  14-teams-en.png  15-daily-en.png  16-game-ru.png
                 17-phone-race-ru.png  18-phone-word-refused-en.png  19-howto-en.png  20-practice-en.png;
                 docs/preview.png (1280x720)
With a folder argument the pictures are copied there too.
"""
import os, shutil, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN, RU = os.path.join(ROOT, "shots", "en"), os.path.join(ROOT, "shots", "ru")
OUT = os.path.join(ROOT, "docs", "screenshots")
PICK = [
    (EN, "u01-home.png", "01-home-en.png"),
    (EN, "u15-duel.png", "02-play-en.png"),
    (EN, "p05-phone-typed.png", "03-phone-en.png"),
    (RU, "u01-home.png", "04-home-ru.png"),
    (EN, "p01-lobby.png", "05-lobby-en.png"),
    (EN, "p06-phone-notepad.png", "06-phone-notepad-en.png"),
    (RU, "p03-phone-set.png", "07-phone-set-ru.png"),
    (EN, "p08-tv-cracked.png", "08-cracked-en.png"),
    (EN, "p09-final.png", "09-final-en.png"),
    (RU, "u13-set.png", "10-set-remote-ru.png"),
    (RU, "u17-words.png", "11-words-ru.png"),
    (EN, "u18-colors.png", "12-colors-en.png"),
    (EN, "u20-four.png", "13-four-en.png"),
    (EN, "p14-teams.png", "14-teams-en.png"),
    (EN, "u09-daily.png", "15-daily-en.png"),
    (RU, "p07-tv-duel.png", "16-game-ru.png"),
    (RU, "p12-phone-race.png", "17-phone-race-ru.png"),
    (EN, "p11-phone-word-refused.png", "18-phone-word-refused-en.png"),
    (EN, "u02-howto.png", "19-howto-en.png"),
    (EN, "u07-practice-final.png", "20-practice-en.png"),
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
        if "phone" in src:
            w, h = im.size
            im = im.resize((1080, int(h * 1080 / w)), Image.LANCZOS)
            if im.size[1] > 1920:
                im = im.crop((0, 0, 1080, 1920))
        im.save(os.path.join(OUT, dst), optimize=True)
        if extra:
            shutil.copy(os.path.join(OUT, dst), os.path.join(extra, dst))
        print("  ok  " + dst)
    prev = os.path.join(EN, "u15-duel.png")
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
