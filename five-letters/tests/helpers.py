"""Shared helpers: keyboard-only driving of «5 букв»."""
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
# The Russian suites (test_game, test_hints, test_xmas) open the page with ?lang=ru;
# test_en.py opens it without a parameter (English is the default on first launch).
URL = (ROOT / "src" / "index.html").as_uri() + "?lang=ru"
URL_EN = (ROOT / "src" / "index.html").as_uri()
SHOTS = ROOT / "shots"
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
KB = ["йцукенгшщзхъ", "фывапролджэ", "ячсмитьбю"]


def focus_id(page):
    return page.evaluate("() => TV.focused() ? TV.focused().getAttribute('data-id') : null")


def screen(page):
    return page.evaluate("() => TV.current().name")


def goto_key(page, target_id):
    """Move the focus to a keyboard key using arrows only (rows first, then along the row)."""
    has_hint = page.evaluate("() => !!document.querySelector('[data-id=\"k-hint\"]')")
    KB = page.evaluate("() => FiveLetters.keyboard")         # ЙЦУКЕН or QWERTY, by the page language
    def pos(i):
        if i == "k-del": return (3, 0)
        if i == "k-go": return (3, 1)
        if i == "k-hint": return (3, 2)
        ch = i[2:]
        for r, row in enumerate(KB):
            if ch in row: return (r, row.index(ch))
        raise AssertionError("not a key: %r" % i)
    tr, tc = pos(target_id)
    for _ in range(60):
        cur = focus_id(page)
        if cur == target_id:
            return
        r, c = pos(cur)
        if r != tr:
            page.keyboard.press("ArrowDown" if (tr - r) % 4 <= 2 else "ArrowUp")
        else:
            n = (3 if has_hint else 2) if r == 3 else len(KB[r])
            page.keyboard.press("ArrowRight" if (tc - c) % n <= n // 2 else "ArrowLeft")
    raise AssertionError("could not reach %s (at %s)" % (target_id, focus_id(page)))


def type_word(page, word, submit=True):
    for ch in word.replace("ё", "е"):
        goto_key(page, "k-" + ch)
        page.keyboard.press("Enter")
    if submit:
        goto_key(page, "k-go")
        page.keyboard.press("Enter")


def shot(page, name, wait=450):
    SHOTS.mkdir(exist_ok=True)
    page.wait_for_timeout(wait)
    page.screenshot(path=str((SHOTS / (name + ".png")) if not name.startswith("/") else name + ".png"))
