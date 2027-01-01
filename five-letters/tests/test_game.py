#!/usr/bin/env python3
"""End-to-end test of «5 букв». Keyboard only (arrows, Enter, Escape = Back).

    python3 tests/test_game.py        # run all checks + write screenshots into shots/

The page is opened from file:// at 1920x1080. The clock is pinned with Playwright's
clock.set_fixed_time (only Date is fixed; timers run normally) so that daily mode is testable.
"""
import datetime
import random
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ARROWS, KB, ROOT, URL, focus_id, goto_key, screen, shot, type_word  # noqa: E402

KIT = ROOT.parent / "kit"
passed = []
errors = []
requests = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


# ---------------------------------------------------------------- focus-graph walker (from kit/tests)
JS_TAG = """() => {
  const list = TV.focusables();
  list.forEach((el, i) => { if (!el.hasAttribute('data-tid')) el.setAttribute('data-tid', 't' + (window.__tid = (window.__tid || 0) + 1)); });
  return list.map(el => el.getAttribute('data-tid'));
}"""
JS_CUR = "() => { const f = TV.focused(); return f ? f.getAttribute('data-tid') : null; }"


def cur(page):
    return page.evaluate(JS_CUR)


def explore(page, label):
    """Walk the focus graph with real arrow presses until every (node, direction) is known."""
    ids = page.evaluate(JS_TAG)
    known = {}
    drifts = 0
    node = cur(page)
    check(node in ids, "%s: something is focused initially" % label)
    start = node
    while True:
        queue, seen, target = [(node, [])], {node}, None
        while queue:
            n, path = queue.pop(0)
            missing = [d for d in ARROWS if d not in known.get(n, {})]
            if missing:
                target = (n, path, missing[0])
                break
            for d, m in known[n].items():
                if m not in seen:
                    seen.add(m)
                    queue.append((m, path + [d]))
        if target is None:
            break
        n, path, d = target
        drift = False
        at = node
        for step in path:
            page.keyboard.press(ARROWS[step])
            now = cur(page)
            if now != known[at][step]:
                known[at][step] = now
                drift = True
                at = now
                break
            at = now
        if drift:
            drifts += 1
            assert drifts < 400, "%s: navigation graph never settles" % label
            node = at
            continue
        page.keyboard.press(ARROWS[d])
        after = cur(page)
        assert after in ids, "%s: focus left the scope (%s)" % (label, after)
        known.setdefault(n, {})[d] = after
        node = after
    visited = set(known.keys())
    if drifts:
        print("      (%s: %d state-dependent edges re-learned)" % (label, drifts))
    check(visited == set(ids), "%s: arrows reach all %d focusables (reached %d)" % (label, len(ids), len(visited)))
    check(page.evaluate("() => document.querySelectorAll('.is-focus').length") == 1, "%s: exactly one .is-focus" % label)
    queue, seen = [(node, [])], {node}
    while queue:
        n, path = queue.pop(0)
        if n == start:
            for step in path:
                page.keyboard.press(ARROWS[step])
            break
        for d, m in known[n].items():
            if m not in seen:
                seen.add(m)
                queue.append((m, path + [d]))
    check(cur(page) == start, "%s: can walk back to the initial element" % label)
    return known


# ---------------------------------------------------------------- helpers
def py_evaluate(guess, target):
    """Independent Wordle marking (different algorithm from the game's) for cross-checking."""
    res = ["a"] * 5
    pool = list(target)
    for i in range(5):
        if guess[i] == target[i]:
            res[i] = "c"
            pool[i] = None
    for i in range(5):
        if res[i] == "c":
            continue
        if guess[i] in pool:
            res[i] = "p"
            pool[pool.index(guess[i])] = None
    return res


def new_page(browser, when, storage=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.clock.set_fixed_time(when)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.goto(URL)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(500)       # entrance animation: geometry is stable afterwards
    return ctx, page


def set_time(page, when):
    page.clock.set_fixed_time(when)


def store(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem('tv.five-letters.' + k))", key)


def msg(page):
    return page.evaluate("() => document.querySelector('.fl-msg').textContent")


def board(page):
    return page.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('.fl-board .fl-rowline'), r =>
        Array.prototype.map.call(r.children, t => (t.textContent || '_') + (t.classList.contains('s-c') ? 'c' : t.classList.contains('s-p') ? 'p' : t.classList.contains('s-a') ? 'a' : '.')).join(' '))""")


def wrong_words(page, target, n):
    """n valid guesses that are not the answer (taken from the answer list, deterministic)."""
    words = page.evaluate("() => FiveLetters.answers.map(FiveLetters.norm)")
    rnd = random.Random(7)
    rnd.shuffle(words)
    return [w for w in words if w != target][:n]


def home_open(page, tile):
    """From the home screen: move to a tile by its data-id and press OK."""
    routes = {"daily": [], "free": ["ArrowDown"], "modes": ["ArrowDown", "ArrowRight"], "stats": ["ArrowDown", "ArrowDown"],
              "how": ["ArrowDown", "ArrowDown", "ArrowRight"], "settings": ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight"]}
    check(screen(page) == "home", "at home before opening " + tile)
    for _ in range(6):                         # go to the daily tile first (up from anywhere wraps to it)
        if focus_id(page) == "daily":
            break
        page.keyboard.press("ArrowLeft" if focus_id(page) == "xmas" else "ArrowUp")
    for k in routes[tile]:
        page.keyboard.press(k)
    check(focus_id(page) == tile, "home: focus on «%s»" % tile)
    page.keyboard.press("Enter")


D1 = datetime.datetime(2026, 12, 19, 20, 15, 30)
D2 = datetime.datetime(2026, 12, 20, 9, 0, 0)
D4 = datetime.datetime(2026, 12, 22, 9, 0, 0)


def main():
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ================================================= 1. screens, focus graphs, screenshots
        print("== screens and focus")
        ctx, page = new_page(browser, D1)
        check(page.evaluate("() => document.querySelectorAll('.tv-hints').length >= 1"), "home: hints footer present")
        shot(page, "01-home")
        explore(page, "home")
        check(focus_id(page) == "daily", "home: «Слово дня» has the initial focus")
        page.keyboard.press("ArrowDown")
        check(focus_id(page) == "free", "home: Down from the wide daily tile goes to the left tile")
        page.keyboard.press("ArrowUp")

        home_open(page, "how")
        check(screen(page) == "how", "how-to screen opens")
        shot(page, "02-how")
        explore(page, "how")
        page.keyboard.press("Escape")
        check(screen(page) == "home" and focus_id(page) == "how", "Back from how-to returns to its tile")

        home_open(page, "settings")
        check(screen(page) == "settings", "settings open")
        shot(page, "03-settings")
        explore(page, "settings")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter")
        check(page.evaluate("() => document.documentElement.classList.contains('fl-hc')"), "settings: high-contrast palette switches on")
        check(store(page, "settings")["hc"] is True, "settings: high contrast is persisted")
        shot(page, "04-settings-contrast")
        page.keyboard.press("Enter")
        check(not page.evaluate("() => document.documentElement.classList.contains('fl-hc')"), "settings: high contrast switches off again")
        page.keyboard.press("ArrowUp")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is False, "settings: sound off")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is True, "settings: sound on")
        for _ in range(6):
            page.keyboard.press("ArrowDown")
        check(focus_id(page) == "reset", "settings: reset row reachable")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.dialogOpen()"), "settings: reset asks first")
        shot(page, "05-settings-reset-dialog")
        explore(page, "reset dialog")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()") and screen(page) == "settings", "Back closes the reset dialog only")
        page.keyboard.press("Escape")

        home_open(page, "stats")
        check(screen(page) == "stats", "stats open")
        shot(page, "06-stats-empty")
        explore(page, "stats")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from stats")

        # ================================================= 2. keyboard behaviour (free play)
        print("== keyboard")
        home_open(page, "free")
        check(screen(page) == "game", "free play opens the game")
        check(focus_id(page) == "k-р", "game: focus starts on the centre key «р»")
        target = page.evaluate("() => FiveLetters.norm(JSON.parse(localStorage.getItem('tv.five-letters.free')).answer)")
        shot(page, "07-game-empty")
        known = explore(page, "game keyboard")
        check(len(known) == 35, "game: 32 letters + Стереть + Проверить + Подсказка are focusable (%d)" % len(known))
        goto_key(page, "k-й")
        page.keyboard.press("ArrowLeft")
        check(focus_id(page) == "k-ъ", "keyboard: Left from «й» wraps to «ъ»")
        page.keyboard.press("ArrowRight")
        check(focus_id(page) == "k-й", "keyboard: Right from «ъ» wraps to «й»")
        page.keyboard.press("ArrowUp")
        check(focus_id(page) == "k-del", "keyboard: Up from the top row wraps to the action row")
        page.keyboard.press("ArrowDown")
        check(focus_id(page) == "k-й", "keyboard: Down from the action row wraps to the top row, same column")
        goto_key(page, "k-э")
        page.keyboard.press("ArrowRight")
        check(focus_id(page) == "k-ф", "keyboard: middle row wraps")
        goto_key(page, "k-г")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowUp")
        check(focus_id(page) == "k-г", "keyboard: down-down-up-up returns to the same key (sticky column)")

        # Back on an empty first row leaves at once (nothing to lose), state stays
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back on a fresh game goes straight to the menu")
        home_open(page, "free")
        check(page.evaluate("() => FiveLetters.norm(JSON.parse(localStorage.getItem('tv.five-letters.free')).answer)") == target,
              "free play: the same game is resumed, not a new word")

        # typing, Back = delete, auto-jump
        type_word(page, "сл", submit=False)
        check(board(page)[0].startswith("с. л. _."), "typed letters appear in the first row")
        check(msg(page) == "Ещё 3 буквы", "status line counts the missing letters")
        page.keyboard.press("Escape")
        check(board(page)[0].startswith("с. _."), "Back deletes the last letter")
        check(screen(page) == "game" and not page.evaluate("() => TV.dialogOpen()"), "Back with letters does not leave the game")
        page.keyboard.press("Escape")
        check(board(page)[0].startswith("_."), "Back deletes down to an empty row")

        # too short
        type_word(page, "ко", submit=True)
        check(msg(page) == "Нужно пять букв", "short word: clear message")
        check(len(store(page, "free")["guesses"]) == 0, "short word: no attempt used")
        page.keyboard.press("Escape"); page.keyboard.press("Escape")

        # auto-jump to «Проверить» and back
        type_word(page, "абвг", submit=False)
        goto_key(page, "k-д")
        page.keyboard.press("Enter")
        check(focus_id(page) == "k-go", "after the 5th letter the focus jumps to «Проверить»")
        check(page.evaluate("() => document.querySelector('[data-id=\"k-go\"]').classList.contains('is-ready')"), "«Проверить» looks ready")
        page.keyboard.press("Enter")
        check(msg(page) == "Такого слова нет в словаре", "invalid word: clear message")
        check(page.evaluate("() => document.querySelectorAll('.fl-board .tv-anim-shake').length") == 1, "invalid word: the row shakes")
        check(len(store(page, "free")["guesses"]) == 0, "invalid word: no attempt used")
        shot(page, "08-game-invalid-word", 120)
        page.keyboard.press("Escape")
        check(focus_id(page) == "k-д", "Back after the jump returns the focus to the last letter key")
        check(board(page)[0].startswith("а. б. в. г. _."), "…and deletes that letter")
        # sixth letter is refused
        goto_key(page, "k-д"); page.keyboard.press("Enter")
        goto_key(page, "k-а"); page.keyboard.press("Enter")
        check(board(page)[0] == "а. б. в. г. д.", "a sixth letter is not accepted")
        check("Уже пять букв" in msg(page), "sixth letter: message")
        for _ in range(5):
            page.keyboard.press("Escape")

        # colour keys (no desktop key exists: fed through TV.press, as the kit README says)
        type_word(page, "поез", submit=False)
        page.evaluate("() => TV.press(TV.KEY.RED)")
        check(board(page)[0].startswith("п. о. е. _."), "red key deletes a letter")
        type_word(page, "зд", submit=False)
        w1 = "поезд" if target != "поезд" else "сосна"
        if w1 != "поезд":
            for _ in range(5):
                page.keyboard.press("Escape")
            type_word(page, w1, submit=False)
        page.evaluate("() => TV.press(TV.KEY.GREEN)")
        page.wait_for_timeout(1200)
        g = store(page, "free")
        check(g["guesses"] == [w1], "green key submits the word")
        marks = py_evaluate(w1, target)
        check(board(page)[0] == " ".join(w1[i] + marks[i] for i in range(5)), "row is marked exactly as Wordle would (%s vs %s)" % (w1, target))
        check(focus_id(page) == "k-р", "after a valid word the focus returns to the centre key")
        for i, ch in enumerate(w1):
            cls = page.evaluate("(c) => document.querySelector('[data-id=\"k-' + c + '\"]').className", ch)
            best = max((py_evaluate(w1, target)[j] for j in range(5) if w1[j] == ch), key="apc".index)
            check(("s-" + best) in cls, "key «%s» coloured as %s" % (ch, best))

        # duplicate
        type_word(page, w1)
        check(msg(page) == "Это слово уже было", "repeated word is refused")
        check(len(store(page, "free")["guesses"]) == 1, "repeated word: no attempt used")
        for _ in range(5):
            page.keyboard.press("Escape")

        # typing straight through the reveal animation
        w2 = [w for w in ("кошка", "туман") if w != target][0]
        type_word(page, w2)
        goto_key(page, "k-с"); page.keyboard.press("Enter")       # immediately, no wait
        b = board(page)
        m2 = py_evaluate(w2, target)
        check(b[1] == " ".join(w2[i] + m2[i] for i in range(5)), "a key press during the reveal finishes it at once")
        check(b[2].startswith("с."), "…and the letter is typed into the next row")
        shot(page, "09-game-midway")

        # leave dialog
        page.keyboard.press("Escape")       # deletes «с»
        page.keyboard.press("Escape")       # empty row + guesses made -> dialog
        check(page.evaluate("() => TV.dialogOpen()"), "Back on an empty row asks before leaving")
        shot(page, "10-game-leave-dialog")
        explore(page, "leave dialog")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()") and screen(page) == "game", "Back closes the dialog, game goes on")
        page.keyboard.press("Escape")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")       # «В меню»
        check(screen(page) == "home", "«В меню» leaves to the home screen")
        check(page.evaluate("() => document.querySelector('[data-id=\"free\"] .tv-tile-sub').textContent") == "Продолжить: попытка 3 из 6",
              "home: free tile offers to continue")
        shot(page, "11-home-continue")

        # resume after a full reload
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        home_open(page, "free")
        b = board(page)
        check(b[0][0] == w1[0] and b[1][0] == w2[0] and b[2].startswith("_."), "reload: both earlier rows are restored")
        check("s-" in page.evaluate("(c) => document.querySelector('[data-id=\"k-' + c + '\"]').className", w1[0]), "reload: key colours are restored")

        # give up
        page.keyboard.press("Escape")
        page.keyboard.press("ArrowRight"); page.keyboard.press("ArrowRight")
        check(page.evaluate("() => TV.focused().textContent") == "Сдаться", "leave dialog: «Сдаться» reachable")
        page.keyboard.press("Enter")
        check(screen(page) == "result", "giving up shows the result")
        shown = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-result-main .fl-tile--l'), t => t.textContent).join('')")
        check(page.evaluate("(w) => FiveLetters.norm(w)", shown) == target, "result reveals the hidden word (%s)" % shown)
        st = store(page, "stats")["free"]
        check(st["played"] == 1 and st["wins"] == 0 and st["streak"] == 0, "give up counts as a lost game")
        shot(page, "12-result-gave-up")
        explore(page, "result (lost)")

        # ================================================= 3. free play: win, another word
        print("== free play win / loss")
        check(focus_id(page) == "again", "result: «Ещё слово» focused")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "«Ещё слово» starts a new game")
        t2 = page.evaluate("() => FiveLetters.norm(JSON.parse(localStorage.getItem('tv.five-letters.free')).answer)")
        check(t2 != target, "new game has a different word")
        check(board(page)[0].startswith("_."), "new game: empty board")
        check(page.evaluate("() => document.querySelectorAll('.fl-key.s-a, .fl-key.s-p, .fl-key.s-c').length") == 0, "new game: clean keyboard")
        wr = wrong_words(page, t2, 2)
        type_word(page, wr[0]); page.wait_for_timeout(1100)
        type_word(page, wr[1]); page.wait_for_timeout(1100)
        type_word(page, t2)
        shot(page, "13-game-won", 1150)
        check(msg(page) == "Отлично!", "win: praise for the 3rd attempt")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=4000)
        check(True, "win leads to the result screen by itself")
        shot(page, "14-result-won-free")
        st = store(page, "stats")["free"]
        check(st["played"] == 2 and st["wins"] == 1 and st["streak"] == 1 and st["dist"] == [0, 0, 1, 0, 0, 0], "win is recorded in stats")
        explore(page, "result (won)")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from the result goes to the menu (not into the finished round)")

        # lose a full game
        home_open(page, "free")
        t3 = page.evaluate("() => FiveLetters.norm(JSON.parse(localStorage.getItem('tv.five-letters.free')).answer)")
        check(t3 not in (target, t2) and board(page)[0].startswith("_."), "a finished game is not resumed: fresh word")
        for i, w in enumerate(wrong_words(page, t3, 6)):
            type_word(page, w)
            if i < 5:
                page.wait_for_timeout(1050)
        shot(page, "15-game-lost", 1150)
        check(msg(page) == "Попытки закончились", "loss: message")
        page.keyboard.press("Enter")        # skip the pause
        check(screen(page) == "result", "OK skips the pause before the result")
        shown = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-result-main .fl-tile--l'), t => t.textContent).join('')")
        check(page.evaluate("(w) => FiveLetters.norm(w)", shown) == t3, "loss: the word is revealed")
        st = store(page, "stats")["free"]
        check(st["played"] == 3 and st["wins"] == 1 and st["streak"] == 0 and st["best"] == 1, "loss recorded, streak reset, best kept")
        shot(page, "16-result-lost")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "home", "«В меню» from the result")

        # ё handling: answer «актёр» typed as «актер»
        page.evaluate("() => localStorage.setItem('tv.five-letters.free', JSON.stringify({answer: 'актёр', guesses: [], status: 'playing'}))")
        home_open(page, "free")
        type_word(page, "актер")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        shown = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-result-main .fl-tile--l'), t => t.textContent).join('')")
        check(shown == "актёр", "ё: «актер» wins and the result shows «актёр»")
        st = store(page, "stats")["free"]
        check(st["dist"][0] == 1 and st["streak"] == 1, "first-attempt win recorded")
        shot(page, "17-result-yo-first-try")
        page.keyboard.press("Escape")

        # auto-jump can be switched off
        home_open(page, "settings")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter")
        check(store(page, "settings")["auto"] is False, "settings: auto-jump off is persisted")
        page.keyboard.press("Escape")
        home_open(page, "free")
        type_word(page, "поезд", submit=False)
        check(focus_id(page) == "k-д", "with auto-jump off the focus stays on the letter")
        for _ in range(5):
            page.keyboard.press("Escape")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "back at home")
        home_open(page, "settings")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter")
        page.keyboard.press("Escape")

        # stats screen with data, both tabs
        home_open(page, "stats")
        page.keyboard.press("ArrowDown")
        check(page.evaluate("() => TV.current().root.querySelector('.fl-stat-value').textContent") == "4", "stats: free tab shows 4 games")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.fl-stat-value')[1].textContent") == "50%", "stats: win rate 50%")
        shot(page, "18-stats-free")
        page.keyboard.press("Escape")

        # ================================================= 4. daily mode
        print("== daily")
        word1 = page.evaluate("() => FiveLetters.norm(FiveLetters.dailyWord(TV.dayNumber()))")
        home_open(page, "daily")
        check(screen(page) == "game", "daily opens the game")
        check(page.evaluate("() => TV.current().root.querySelector('.tv-title-sub').textContent") == "Слово дня № 353", "daily: issue number in the header")
        wr = wrong_words(page, word1, 3)
        type_word(page, wr[0]); page.wait_for_timeout(1050)
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()"), "daily: leaving asks")
        check(page.evaluate("() => document.querySelectorAll('.tv-dialog .tv-btn').length") == 2, "daily: no «Сдаться» (one attempt a day)")
        shot(page, "19-daily-leave-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(page.evaluate("() => document.querySelector('.fl-daily .tv-tile-sub').textContent") == "Продолжить: попытка 2 из 6", "home: daily tile offers to continue")
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        home_open(page, "daily")
        check(board(page)[0][0] == wr[0][0] and board(page)[1].startswith("_."), "daily: progress survives a reload")
        type_word(page, wr[1]); page.wait_for_timeout(1050)
        type_word(page, wr[2]); page.wait_for_timeout(1050)
        type_word(page, word1)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        shot(page, "20-result-daily-won")
        cd = page.evaluate("() => TV.current().root.querySelector('.tv-header-right .tv-chip b').textContent")
        check(cd == "03:44:30", "daily result: countdown to midnight (03:44:30), got %s" % cd)
        st = store(page, "stats")["daily"]
        check(st["played"] == 1 and st["wins"] == 1 and st["streak"] == 1 and st["dist"] == [0, 0, 0, 1, 0, 0], "daily win recorded")
        explore(page, "result (daily)")
        page.keyboard.press("Escape")
        sub = page.evaluate("() => document.querySelector('.fl-daily .tv-tile-sub').textContent")
        check(sub == "Угадано с 4-й попытки · выпуск № 353", "home: daily tile shows the result (%s)" % sub)
        check(page.evaluate("() => document.querySelector('.fl-daily-badge').textContent").endswith("03:44:30"), "home: daily tile shows the countdown to the next word")
        check(page.evaluate("() => TV.current().root.querySelector('.tv-header-right .tv-chip b').textContent") == "1", "home: streak chip = 1")
        shot(page, "21-home-daily-done")
        home_open(page, "daily")
        check(screen(page) == "result", "daily can not be replayed the same day: the result opens instead")
        page.keyboard.press("Escape")

        # persists across reload, still the same day
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        home_open(page, "daily")
        check(screen(page) == "result", "after a reload the day's result is still remembered")
        page.keyboard.press("Escape")

        # determinism: a brand-new profile on the same date gets the same word
        ctx2, page2 = new_page(browser, datetime.datetime(2026, 12, 19, 0, 0, 5))
        check(page2.evaluate("() => FiveLetters.norm(FiveLetters.dailyWord(TV.dayNumber()))") == word1, "daily word is the same for another profile on the same date")
        days = page2.evaluate("() => { var o = []; for (var d = 0; d < 400; d++) o.push(FiveLetters.dailyWord(TV.dayNumber() + d)); return o; }")
        check(len(set(days)) == 400, "400 consecutive days give 400 different words")
        home_open(page2, "daily")
        type_word(page2, word1)
        page2.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        check(page2.evaluate("() => TV.current().root.querySelector('.tv-h1').textContent") == "Гениально!", "the other profile solves it with the same word")
        ctx2.close()

        # next day: new word, streak grows
        set_time(page, D2)
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        word2 = page.evaluate("() => FiveLetters.norm(FiveLetters.dailyWord(TV.dayNumber()))")
        check(word2 != word1, "next day: another word")
        check(page.evaluate("() => document.querySelector('.fl-daily-badge').textContent").endswith("№ 354"), "next day: issue № 354")
        check(page.evaluate("() => TV.current().root.querySelector('.tv-header-right .tv-chip b').textContent") == "1", "streak still alive the day after")
        home_open(page, "daily")
        check(screen(page) == "game" and board(page)[0].startswith("_."), "next day: fresh daily game")
        type_word(page, word2)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        st = store(page, "stats")["daily"]
        check(st["streak"] == 2 and st["best"] == 2 and st["played"] == 2, "consecutive day: streak 2")
        shot(page, "22-result-daily-streak")
        page.keyboard.press("Escape")

        # skip a day: streak shown as 0, then restarts at 1; lose the daily
        set_time(page, D4)
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        check(page.evaluate("() => TV.current().root.querySelector('.tv-header-right .tv-chip b').textContent") == "0", "a missed day breaks the streak on the home chip")
        word4 = page.evaluate("() => FiveLetters.norm(FiveLetters.dailyWord(TV.dayNumber()))")
        home_open(page, "daily")
        for i, w in enumerate(wrong_words(page, word4, 6)):
            type_word(page, w)
            if i < 5:
                page.wait_for_timeout(1050)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=5000)
        st = store(page, "stats")["daily"]
        check(st["played"] == 3 and st["wins"] == 2 and st["streak"] == 0 and st["best"] == 2, "daily loss recorded, best streak kept")
        shot(page, "23-result-daily-lost")
        check(focus_id(page) == "free", "daily result offers free play")
        page.keyboard.press("Enter")
        check(screen(page) == "game" and page.evaluate("() => TV.current().root.querySelector('.tv-title-sub').textContent") == "Свободная игра", "«Свободная игра» from the daily result")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "and Back from it goes home")
        sub = page.evaluate("() => document.querySelector('.fl-daily .tv-tile-sub').textContent")
        check(sub == "Не угадано · выпуск № 356", "home: lost daily is shown as such (%s)" % sub)
        home_open(page, "stats")
        shot(page, "24-stats-daily")
        page.keyboard.press("Escape")

        # reset statistics
        home_open(page, "settings")
        for _ in range(6):
            page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(store(page, "stats") is None, "reset wipes the statistics")
        page.keyboard.press("Escape")
        home_open(page, "daily")
        check(screen(page) == "result", "reset keeps today's daily as played")
        page.keyboard.press("Escape")

        # high-contrast game screenshot
        home_open(page, "settings")
        page.keyboard.press("ArrowDown"); page.keyboard.press("Enter"); page.keyboard.press("Escape")
        page.evaluate("() => localStorage.setItem('tv.five-letters.free', JSON.stringify({answer: 'песня', guesses: ['поезд', 'сосна'], status: 'playing'}))")
        home_open(page, "free")
        type_word(page, "пе", submit=False)
        goto_key(page, "k-с")
        shot(page, "25-game-contrast")
        check(board(page)[1] == "сa оa сc нc аa", "repeated letter: the first «с» of «сосна» is absent, the only «с» of «песня» is taken by the exact match")
        goto_key(page, "k-е")
        shot(page, "26-game-contrast-focus-on-known-key")
        for _ in range(2):
            page.keyboard.press("Escape")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        home_open(page, "settings")
        page.keyboard.press("ArrowDown"); page.keyboard.press("Enter"); page.keyboard.press("Escape")

        # exit dialog at home
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()"), "Back at home asks before exiting")
        shot(page, "27-exit-dialog")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()"), "Back closes the exit dialog")

        # ================================================= 5. marking algorithm vs independent implementation
        print("== marking")
        words = page.evaluate("() => FiveLetters.answers.map(FiveLetters.norm)")
        rnd = random.Random(1)
        pairs = [(rnd.choice(words), rnd.choice(words)) for _ in range(4000)]
        pairs += [("сосна", "песня"), ("мамба", "магма"), ("атака", "канат"), ("кокос", "сосок"), ("ааааа", "банан")]
        got = page.evaluate("(ps) => ps.map(p => FiveLetters.evaluate(p[0], p[1]).join(''))", pairs)
        bad = [(pairs[i], got[i]) for i in range(len(pairs)) if got[i] != "".join(py_evaluate(*pairs[i]))]
        check(not bad, "evaluate() agrees with an independent implementation on %d pairs %s" % (len(pairs), bad[:3]))
        check(got[-5] == "aacca", "«сосна» against «песня»: first с absent, с and н in place")
        check(got[-2] == "pcacp", "«кокос» against «сосок»: first к present, second к absent (only one к), both о in place, с present -> %s" % got[-2])
        check(page.evaluate("() => FiveLetters.isValid('актёр') && FiveLetters.isValid('актер') && !FiveLetters.isValid('абвгд')"), "dictionary lookups fold ё")
        check(page.evaluate("() => FiveLetters.answers.every(w => FiveLetters.isValid(w))"), "every answer is a valid guess")

        ctx.close()
        browser.close()

    real_errors = [e for e in errors if "Scripts may close only the windows" not in e]
    check(not real_errors, "no console errors %s" % real_errors[:3])
    net = [u for u in requests if not u.startswith("file://")]
    check(not net, "no network requests %s" % net[:3])
    local = sorted(set(u.split("?")[0].rsplit("/", 1)[1] for u in requests))
    check(local == ["duel.js", "engine.js", "game.css", "game.js", "index.html", "party.js", "tvkit.css", "tvkit.js", "words-answers.js", "words-en.js",
                    "words-guesses.js", "words-hints.js", "words-len-en.js", "words-len-ru.js", "words-xmas.js"], "only the game's own files are loaded %s" % local)
    print("\nALL %d CHECKS PASSED" % len(passed))


if __name__ == "__main__":
    main()
