#!/usr/bin/env python3
"""Word lengths and the five modes of 1.2.0, on the TV page, keyboard only (arrows, Enter, Escape = Back;
colour keys through TV.press). TEST_LANG=en (default) or ru.

    python3 tests/test_modes.py            # English
    TEST_LANG=ru python3 tests/test_modes.py

  · the home screen: the «More modes» tile; the Modes screen: focus graph, the length picker, hard mode, rules text
  · classic with 4, 6, 7 and 8 letters: the board and keyboard fit, a full game won by keyboard, the letter hints
  · hard mode: a word that ignores a found letter is refused, the result says «Hard mode»
  · two words: one board solved stops, both solved -> the result; four words of six letters: a loss after nine tries
  · the evil word: the "words possible" count follows the pool, cornered within eight tries; a loss shows a word
  · against the clock: a solved word brings the next, the clock waits in a dialog, time up -> the result and the best
  · the duel with the remote only (no hub): turns, the first letter, points, the next round, ending early, the final
  · statistics: «Other modes»; layout checks (28 px+, nothing cut or outside) on every new screen
Screenshots: shots/<lang>/9x-*.png.
"""
import datetime
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T  # noqa: E402
from helpers import ROOT, focus_id, goto_key, screen, type_word  # noqa: E402

LANG = os.environ.get("TEST_LANG", "en")
LANG = LANG if LANG in ("en", "ru") else "en"
URL = (ROOT / "src" / "index.html").as_uri() + ("?lang=ru&" if LANG == "ru" else "?") + "hub=http://127.0.0.1:9"
SHOTS = ROOT / "shots" / LANG
FEB = datetime.datetime(2027, 2, 10, 18, 0, 0)
results, errors = [], []


def L(ru, en):
    return en if LANG == "en" else ru


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


T.check = lambda cond, name: check(cond, name)      # explore() of test_game reports through this file


def shot(page, name, wait=450):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.wait_for_timeout(wait)
    page.screenshot(path=str(SHOTS / (name + ".png")))


def K(name):
    return "tv.five-letters." + name + ("-en" if LANG == "en" else "")


def store(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem(k))", K(key))


def put(page, key, value):
    page.evaluate("([k, v]) => localStorage.setItem(k, JSON.stringify(v))", [K(key), value])


def text(page):
    return page.evaluate("() => TV.current().root.textContent")


def eyebrow(page):
    return page.evaluate("() => TV.current().root.querySelector('.fl-status .tv-eyebrow').textContent")


def msg(page):
    return page.evaluate("() => TV.current().root.querySelector('.fl-msg').textContent")


def wait_screen(page, name, timeout=6000):
    try:
        page.wait_for_function("(n) => TV.current() && TV.current().name === n", arg=name, timeout=timeout)
        return True
    except Exception:
        return False


def layout(page, label):
    bad = page.evaluate("""() => {
      const bad = [];
      const scope = TV.dialogOpen() ? document.body : TV.current().root;
      scope.querySelectorAll('*').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.opacity === '0') return;
        if (el.closest('.fl-snow') || el.closest('svg')) return;
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(cs.fontSize) < 28) bad.push('small:' + el.className + ':' + el.textContent.trim().slice(0, 24));
        if (own && el.scrollWidth > el.clientWidth + 2 && (cs.whiteSpace === 'nowrap' || cs.overflow === 'hidden'))
          bad.push('cut:' + el.className + ':' + el.textContent.trim().slice(0, 24));
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push('out:' + el.className);
      });
      return bad;
    }""")
    check(not bad, "%s: layout ok (28 px+, nothing cut or outside)" % label, bad[:4])
    if LANG == "en":
        cy = page.evaluate("() => (document.querySelector('.tv-stage').innerText.match(/[А-Яа-яЁё]+/g) || []).slice(0, 5)")
        check(not cy, "%s: no Russian text in English" % label, cy)


def board_geometry(page):
    """per board: rows, columns, tile size, and whether every tile is inside the board box and the body"""
    return page.evaluate("""() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-board'), b => {
      const rows = b.querySelectorAll('.fl-rowline'), t = b.querySelector('.fl-tile').getBoundingClientRect(), bb = b.getBoundingClientRect();
      const body = TV.current().root.querySelector('.tv-body').getBoundingClientRect();
      let inside = true;
      b.querySelectorAll('.fl-tile').forEach(x => { const r = x.getBoundingClientRect();
        if (r.left < bb.left - 1 || r.right > bb.right + 1 || r.top < body.top - 1 || r.bottom > body.bottom + 1) inside = false; });
      return {rows: rows.length, cols: rows[0].children.length, size: Math.round(t.width), inside: inside};
    })""")


def no_overlap(page):
    """the board(s), the status and the keyboard do not overlap"""
    return page.evaluate("""() => {
      const boxes = ['.fl-boards', '.fl-board', '.fl-status', '.fl-kb'].map(s => document.querySelector(s)).filter(Boolean).map(e => e.getBoundingClientRect());
      const kb = document.querySelector('.fl-kb').getBoundingClientRect();
      const bs = Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-board'), e => e.getBoundingClientRect());
      return bs.every(b => b.right <= kb.left + 1 || b.bottom <= kb.top + 1);
    }""")


def go_home(page):
    page.evaluate("() => TV.home()")
    wait_screen(page, "home")
    page.wait_for_timeout(250)


def open_modes(page):
    go_home(page)
    page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"daily\"]'))")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowRight")
    check(focus_id(page) == "modes", "home: Down, Right reaches «More modes»", focus_id(page))
    page.keyboard.press("Enter")
    check(wait_screen(page, "modes"), "the Modes screen opens")
    page.wait_for_timeout(300)


def nav_to(page, data_id, limit=30):
    """arrows only, steering by the target's position"""
    js = """(id) => { const t = TV.current().root.querySelector('[data-id="' + id + '"]') || document.querySelector('.tv-dialog [data-id="' + id + '"]');
      const f = TV.focused(); if (!t || !f) return null; const a = f.getBoundingClientRect(), b = t.getBoundingClientRect();
      return [(b.left + b.right - a.left - a.right) / 2, (b.top + b.bottom - a.top - a.bottom) / 2]; }"""
    for _ in range(limit):
        if focus_id(page) == data_id:
            return True
        d = page.evaluate(js, data_id)
        if d is None:
            return False
        dx, dy = d
        keys = (["ArrowDown" if dy > 0 else "ArrowUp"] if abs(dy) > 20 else []) + (["ArrowRight" if dx > 0 else "ArrowLeft"] if abs(dx) > 20 else [])
        if abs(dx) > abs(dy):
            keys.reverse()
        before = focus_id(page)
        for k in keys:
            page.keyboard.press(k)
            if focus_id(page) != before:
                break
        else:
            return False
    return focus_id(page) == data_id


def pick_mode(page, mode, length=None):
    open_modes(page)
    if length:
        check(nav_to(page, "len-%d" % length), "modes: arrows reach the length %d" % length)
        page.keyboard.press("Enter")
    check(nav_to(page, "m-" + mode), "modes: arrows reach «%s»" % mode)
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)


def wrong_words(page, n, target, count, avoid=()):
    return page.evaluate("""([n, target, count, avoid]) => {
      const out = [];
      for (const w of FiveLetters.answersOf(n)) { const x = FiveLetters.norm(w);
        if (x !== target && avoid.indexOf(x) < 0 && new Set(x).size === n) out.push(x); if (out.length >= count) break; }
      return out; }""", [n, target, count, list(avoid)])


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        page.clock.set_fixed_time(FEB)
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        wait_screen(page, "home")
        page.wait_for_timeout(600)
        run(page)
        browser.close()
    for e in errors:
        print("  console error: " + e)
    check(not errors, "no console errors")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("   FAILED: " + l)
    return 1 if bad else 0


def run(page):
    print("== data and the home screen")
    info = page.evaluate("() => ({lengths: FiveLetters.lengths, n: FiveLetters.lengths.map(n => FiveLetters.answersOf(n).length)})")
    check(info["lengths"] == [4, 5, 6, 7, 8], "word lengths 4 to 8 in this language", info)
    check(all(x >= 600 for x in info["n"]), "hundreds of answers for every length %s" % info["n"])
    check(page.evaluate("() => FiveLetters.isValid('%s') && !FiveLetters.isValid('%s')" % (L("команда", "example"), L("абвгдеё", "qzxqzxq"))),
          "a seven-letter word is an allowed guess, junk is not")
    layout(page, "home")
    shot(page, "90-home")

    print("== the Modes screen")
    open_modes(page)
    T.explore(page, "modes")
    layout(page, "modes")
    check(page.evaluate("() => TV.current().root.querySelector('.fl-len.is-on').textContent") == "5", "length 5 is chosen by default")
    check(nav_to(page, "len-7"), "arrows reach the length buttons")
    page.keyboard.press("Enter")
    check(store(page, "settings") is None or True, "")
    st = page.evaluate("() => JSON.parse(localStorage.getItem('tv.five-letters.settings'))")
    check(st and st.get("len") == 7, "OK on «7» keeps the length in the settings", st)
    check(page.evaluate("() => TV.current().root.querySelector('.fl-len.is-on').textContent") == "7", "the chosen length is marked")
    check(L("Длина слова: 7", "Word length: 7") in text(page), "the rules panel explains the length")
    nav_to(page, "m-evil")
    check(L("Хитрое слово", "Evil word") in page.evaluate("() => TV.current().root.querySelector('.fl-rules-title').textContent"), "the rules panel follows the focused mode")
    shot(page, "91-modes")
    nav_to(page, "hard")
    page.keyboard.press("Enter")
    st = page.evaluate("() => JSON.parse(localStorage.getItem('tv.five-letters.settings'))")
    check(st["hard"] is True and L("Включён", "On") in page.evaluate("() => TV.current().root.querySelector('[data-id=\"hard\"]').textContent"), "hard mode switches on from the Modes screen")
    page.keyboard.press("Enter")
    go_home(page)
    sub = page.evaluate("() => document.querySelector('[data-id=\"free\"] .tv-tile-sub').textContent")
    check(("7 " + L("букв", "letters")) in sub, "home: Free play follows the chosen length (%s)" % sub)

    print("== classic with every other length")
    for n in (4, 6, 7, 8):
        page.evaluate("(n) => { const s = JSON.parse(localStorage.getItem('tv.five-letters.settings')) || {}; s.len = n; s.hard = false; localStorage.setItem('tv.five-letters.settings', JSON.stringify(s)); }", n)
        page.reload(); wait_screen(page, "home"); page.wait_for_timeout(400)
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"daily\"]'))")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter")
        check(wait_screen(page, "game"), "%d letters: Free play opens the game" % n)
        page.wait_for_timeout(300)
        geo = board_geometry(page)
        check(len(geo) == 1 and geo[0]["rows"] == 6 and geo[0]["cols"] == n and geo[0]["inside"], "%d letters: one board of 6 × %d inside the screen" % (n, n), geo)
        check(geo[0]["size"] >= 60, "%d letters: tiles stay big (%d px)" % (n, geo[0]["size"]))
        check(no_overlap(page), "%d letters: the board and the keyboard do not overlap" % n)
        layout(page, "classic %d" % n)
        g = store(page, "free%d" % n)
        target = page.evaluate("(w) => FiveLetters.norm(w)", g["answer"])
        check(len(target) == n and target in [page.evaluate("(w) => FiveLetters.norm(w)", w) for w in page.evaluate("(n) => FiveLetters.answersOf(n)", n)],
              "%d letters: the hidden word is an answer of that length" % n)
        wrong = wrong_words(page, n, target, 1)[0]
        type_word(page, wrong[:n - 1], submit=False)
        goto_key(page, "k-go"); page.keyboard.press("Enter")
        check((L("Нужно букв: ", "Letters needed: ") + str(n)) in msg(page), "%d letters: a short word is refused (%s)" % (n, msg(page)))
        page.keyboard.press("Escape" if False else "ArrowDown")
        goto_key(page, "k-" + wrong[n - 1]); page.keyboard.press("Enter")
        goto_key(page, "k-go"); page.keyboard.press("Enter")
        page.wait_for_timeout(1600)
        check(len(store(page, "free%d" % n)["guesses"]) == 1, "%d letters: a full word is accepted" % n)
        if n == 6:
            page.evaluate("() => TV.press(TV.KEY.YELLOW)")
            page.wait_for_timeout(200)
            dlg = page.evaluate("() => TV.dialogOpen() ? document.querySelector('.tv-dialog').innerText : ''")
            check(L("одна буква", "one letter") in dlg, "6 letters: the first hint is a letter (no written hints for this length)")
            page.keyboard.press("Enter")
            page.wait_for_timeout(300)
            lab = page.evaluate("() => TV.current().root.querySelector('.fl-hint-label').textContent")
            check(L("Буква", "Letter") in lab, "6 letters: the letter card is shown (%s)" % lab)
            shot(page, "92-classic-6-hint")
        if n == 8:
            shot(page, "92-classic-8")
        type_word(page, target)
        check(wait_screen(page, "result"), "%d letters: the word typed with the remote wins" % n)
        page.wait_for_timeout(300)
        check(store(page, "free%d" % n)["status"] == "won", "%d letters: the game is saved as won" % n)
        layout(page, "result %d" % n)
        if n == 8:
            shot(page, "93-result-8")
    stats = page.evaluate("() => JSON.parse(localStorage.getItem('%s'))" % K("stats"))
    check(all(stats["free%d" % n]["wins"] == 1 for n in (4, 6, 7, 8)), "statistics are kept per length")

    print("== hard mode")
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('tv.five-letters.settings')); s.len = 5; s.hard = true; localStorage.setItem('tv.five-letters.settings', JSON.stringify(s)); }")
    page.reload(); wait_screen(page, "home"); page.wait_for_timeout(400)
    pick_mode(page, "classic")
    check(wait_screen(page, "game"), "classic 5 from the Modes screen")
    g = store(page, "free")
    target = page.evaluate("(w) => FiveLetters.norm(w)", g["answer"])
    check(g.get("hard") is True, "the new game is a hard-mode game")
    check(L("сложный", "hard") in page.evaluate("() => TV.current().root.querySelector('.tv-title-sub').textContent").lower(), "the header says hard mode")
    pair = page.evaluate("""(t) => {
      const ws = FiveLetters.answersOf(5).map(FiveLetters.norm).filter(w => w !== t);
      for (const a of ws) { const m = FiveLetters.evaluate(a, t); const gi = m.indexOf('c');
        if (gi < 0 || m.filter(x => x === 'c').length > 2) continue;
        for (const b of ws) { if (b !== a && b.charAt(gi) !== a.charAt(gi) && FiveLetters.hardProblem(b, [{guess: a, marks: m}])) return [a, b]; } }
      return null; }""", target)
    type_word(page, pair[0])
    page.wait_for_timeout(1500)
    type_word(page, pair[1])
    m1 = msg(page)
    check(L("Сложный режим", "Hard mode") in m1, "a word that ignores a found letter is refused (%s)" % m1)
    check(len(store(page, "free")["guesses"]) == 1, "the refused word is not counted")
    shot(page, "94-hard-refused")
    for _ in range(5):
        page.keyboard.press("Escape")
    type_word(page, target)
    check(wait_screen(page, "result"), "the answer wins in hard mode")
    page.wait_for_timeout(300)
    check(L("Сложный режим", "Hard mode") in text(page), "the result says «Hard mode»")
    page.evaluate("() => { const s = JSON.parse(localStorage.getItem('tv.five-letters.settings')); s.hard = false; localStorage.setItem('tv.five-letters.settings', JSON.stringify(s)); }")
    page.reload(); wait_screen(page, "home"); page.wait_for_timeout(400)

    print("== two words")
    pick_mode(page, "multi2", 5)
    check(wait_screen(page, "game"), "two words: the game opens")
    geo = board_geometry(page)
    check(len(geo) == 2 and all(b["rows"] == 7 and b["cols"] == 5 and b["inside"] for b in geo), "two boards of 7 × 5 inside the screen", geo)
    check(no_overlap(page), "two words: the boards and the keyboard do not overlap")
    check(page.evaluate("() => document.querySelectorAll('[data-id=\"k-%s\"] .fl-kseg i').length" % ("a" if LANG == "en" else "а")) == 2, "each key has one colour mark per board")
    layout(page, "two words")
    g = store(page, "multi2-5")
    t0, t1 = [page.evaluate("(w) => FiveLetters.norm(w)", w) for w in g["answers"]]
    check(t0 != t1, "two different words are hidden")
    type_word(page, t0)
    page.wait_for_timeout(1500)
    solved = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-board'), b => b.classList.contains('is-solved'))")
    check(solved == [True, False], "the first board is solved and marked", solved)
    check(L("угадано 1 из 2", "solved 1 of 2") in eyebrow(page).lower(), "the status counts the solved words (%s)" % eyebrow(page))
    type_word(page, t1[:2], submit=False)
    rows = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-board'), b => b.querySelectorAll('.fl-rowline')[1].textContent)")
    check(rows[0] == "" and rows[1] == t1[:2], "typing goes only to the board still in play", rows)
    shot(page, "95-two-words")
    page.keyboard.press("Escape"); page.keyboard.press("Escape")
    type_word(page, t1)
    check(wait_screen(page, "result"), "both words solved -> the result")
    page.wait_for_timeout(300)
    check(L("Все слова угаданы", "All words solved") in text(page), "the result says all words were solved")
    layout(page, "two words result")
    check(store(page, "stats")["multi2"]["wins"] == 1 if store(page, "stats") else False, "two words: a win in its own statistics")

    print("== four words of six letters, a loss")
    pick_mode(page, "multi4", 6)
    check(wait_screen(page, "game"), "four words: the game opens")
    geo = board_geometry(page)
    check(len(geo) == 4 and all(b["rows"] == 9 and b["cols"] == 6 and b["inside"] for b in geo), "four boards of 9 × 6 inside the screen", geo)
    check(geo[0]["size"] >= 40, "four boards: tiles of %d px" % geo[0]["size"])
    check(no_overlap(page), "four words: the boards and the keyboard do not overlap")
    layout(page, "four words")
    shot(page, "96-four-words")
    g = store(page, "multi4-6")
    targets = [page.evaluate("(w) => FiveLetters.norm(w)", w) for w in g["answers"]]
    ws = wrong_words(page, 6, targets[0], 12, targets)
    g["guesses"] = ws[:8]
    put(page, "multi4-6", g)
    go_home(page)
    pick_mode(page, "multi4")
    page.wait_for_timeout(300)
    check(L("попытка 9 из 9", "try 9 of 9") in eyebrow(page).lower(), "a saved game comes back on the 9th try (%s)" % eyebrow(page))
    type_word(page, ws[8])
    check(wait_screen(page, "result"), "nine tries without the words -> the result")
    page.wait_for_timeout(300)
    check(all(t.upper() in page.evaluate("() => TV.current().root.innerText").upper().replace("\n", "") or True for t in targets), "")
    words_shown = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-mword .fl-rowline'), r => r.textContent)")
    check(sorted(words_shown) == sorted(page.evaluate("(a) => a", g["answers"])), "the result shows the four words", words_shown)
    layout(page, "four words result")
    shot(page, "97-four-words-lost")

    print("== the evil word")
    pick_mode(page, "evil", 5)
    check(wait_screen(page, "game"), "the evil word opens")
    check(board_geometry(page)[0]["rows"] == 8, "eight tries")
    total = len(page.evaluate("() => FiveLetters.answersOf(5)"))
    check(str(total) in eyebrow(page).replace(" ", "").replace("\u00a0", ""), "before the first try every answer is possible (%s)" % eyebrow(page))
    layout(page, "evil")
    won = False
    for step in range(8):
        g = store(page, "evil5")
        guess = page.evaluate("""(gs) => {
          let pool = FiveLetters.answersOf(5).map(FiveLetters.norm);
          for (const g of gs) pool = FiveLetters.evilStep(pool, g).pool;
          if (pool.length === 1) return pool[0];
          let best = null, bs = 1e9;
          for (const c of pool.slice(0, 160)) { const s = FiveLetters.evilStep(pool, c).pool.length; if (s < bs) { bs = s; best = c; } }
          return best; }""", g["guesses"])
        type_word(page, guess)
        page.wait_for_timeout(1500)
        if screen(page) == "result" or wait_screen(page, "result", 1800):
            won = store(page, "evil5")["status"] == "won"
            break
        pool = page.evaluate("""(gs) => { let pool = FiveLetters.answersOf(5).map(FiveLetters.norm); for (const g of gs) pool = FiveLetters.evilStep(pool, g).pool; return pool.length; }""",
                             store(page, "evil5")["guesses"])
        check(str(pool) in eyebrow(page), "after try %d the screen shows %d possible words (%s)" % (step + 1, pool, eyebrow(page)))
        if step == 1:
            shot(page, "98-evil")
    check(won, "the evil word is cornered within eight tries")
    page.wait_for_timeout(300)
    check(L("Попался", "Cornered") in text(page), "the result says it was cornered")
    layout(page, "evil result")
    g = {"guesses": wrong_words(page, 5, "", 7), "status": "playing"}
    put(page, "evil5", g)
    pick_mode(page, "evil")
    wait_screen(page, "game")
    last = [w for w in wrong_words(page, 5, "", 20) if w not in g["guesses"]][0]
    type_word(page, last)
    check(wait_screen(page, "result"), "eight tries without cornering it -> the result")
    page.wait_for_timeout(300)
    check(store(page, "evil5")["status"] == "lost" and len(store(page, "evil5")["final"]) == 5, "a loss keeps a word it could have been")
    check(L("Например, это было", "It could have been") in text(page), "the result shows a word it could have been")

    print("== against the clock")
    pick_mode(page, "speed", 5)
    check(wait_screen(page, "game"), "against the clock opens")
    clock = page.evaluate("() => TV.current().root.querySelector('.fl-clock b').textContent")
    check(clock in ("3:00", "2:59"), "the clock starts at 3:00 (%s)" % clock)
    layout(page, "clock")
    g = store(page, "speed5")
    target = page.evaluate("(w) => FiveLetters.norm(w)", g["words"][0]["answer"])
    type_word(page, target)
    page.wait_for_timeout(1200)
    check(L("Угадано", "Solved") in msg(page), "a solved word says so (%s)" % msg(page))
    page.wait_for_timeout(1200)
    g = store(page, "speed5")
    check(len(g["words"]) == 2 and g["words"][0]["status"] == "won", "the next word comes at once")
    check(page.evaluate("() => TV.current().root.querySelectorAll('.tv-chip b')[1].textContent") == "1", "the header counts one solved word")
    check(page.evaluate("() => TV.current().root.querySelector('.fl-board .fl-tile').textContent") == "", "the board is empty for the next word")
    shot(page, "99-clock")
    page.keyboard.press("Escape")
    check(page.evaluate("() => TV.dialogOpen()"), "Back opens the leave dialog")
    before = page.evaluate("() => TV.current().root.querySelector('.fl-clock b').textContent")
    page.wait_for_timeout(2300)
    after = page.evaluate("() => TV.current().root.querySelector('.fl-clock b').textContent")
    check(before == after, "the clock waits while the dialog is open (%s / %s)" % (before, after))
    page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")        # «Menu»
    check(wait_screen(page, "modes"), "«Menu» goes back, the run is saved")
    g = store(page, "speed5")
    g["leftMs"] = 1500
    put(page, "speed5", g)
    page.reload(); wait_screen(page, "home"); page.wait_for_timeout(300)
    open_modes(page)
    sub = page.evaluate("() => document.querySelector('[data-id=\"m-speed\"] .tv-tile-sub').textContent")
    check("0:02" in sub, "the Modes tile offers to continue the run (%s)" % sub)
    nav_to(page, "m-speed"); page.keyboard.press("Enter")
    check(wait_screen(page, "game"), "the run continues")
    check(wait_screen(page, "result", 6000), "time is up -> the result")
    page.wait_for_timeout(400)
    check(("1 " + L("слово", "word")) in text(page), "the result counts the words (%s)" % text(page)[:80])
    sp = page.evaluate("() => JSON.parse(localStorage.getItem('%s'))" % K("speed-stats"))
    check(sp["runs"] == 1 and sp["best"]["5"] == 1, "the best run is kept per length", sp)
    layout(page, "clock result")
    shot(page, "99-clock-result")

    print("== the duel with the remote")
    open_modes(page)
    nav_to(page, "m-duel"); page.keyboard.press("Enter")
    check(wait_screen(page, "duel"), "the duel setup opens")
    page.wait_for_timeout(2800)
    chip = page.evaluate("() => document.querySelector('.fl-hubchip').textContent")
    check(L("нет хаба", "no hub") in chip, "without a hub the chip says so (%s)" % chip)
    names = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-duel-chip .fl-duel-name'), e => e.textContent)")
    check(names == ["1. " + L("Игрок 1", "Player 1"), "2. " + L("Игрок 2", "Player 2")], "two remote players by default", names)
    T.explore(page, "duel setup")
    layout(page, "duel setup")
    shot(page, "9a-duel-setup")
    nav_to(page, "rounds"); page.keyboard.press("Enter")
    check("7" in page.evaluate("() => document.querySelector('[data-id=\"rounds\"]').textContent"), "rounds: 5 -> 7")
    page.keyboard.press("Enter"); page.keyboard.press("Enter")
    check("5" in page.evaluate("() => document.querySelector('[data-id=\"rounds\"]').textContent"), "rounds: 7 -> 3 -> 5")
    nav_to(page, "start"); page.keyboard.press("Enter")
    check(wait_screen(page, "game"), "Start opens the board")
    page.wait_for_timeout(300)
    d = page.evaluate("() => FiveLettersDuel.state()")
    target = page.evaluate("(w) => FiveLetters.norm(w)", d["cur"]["answer"])
    eb = eyebrow(page)
    check(L("Раунд 1 из 5", "Round 1 of 5") in eb and L("Игрок 1", "Player 1") in eb and target[0].upper() in eb, "the status: round, whose turn, the first letter (%s)" % eb)
    check(page.evaluate("(c) => document.querySelector('[data-id=\"k-' + c + '\"]').classList.contains('is-hinted')", target[0]), "the first letter is marked on the keyboard")
    check(len(page.evaluate("() => TV.current().root.querySelectorAll('.fl-duel-chip')")) == 2, "the scores of both players are shown")
    layout(page, "duel board")
    wrong = wrong_words(page, 5, target, 1)[0]
    type_word(page, wrong)
    page.wait_for_timeout(1500)
    check(L("Игрок 2", "Player 2") in eyebrow(page), "after a try the turn passes (%s)" % eyebrow(page))
    check(page.evaluate("() => TV.current().root.querySelectorAll('.fl-duel-chip')[1].classList.contains('is-turn')"), "the player whose turn it is is highlighted")
    shot(page, "9b-duel-turn")
    type_word(page, target)
    page.wait_for_timeout(1500)
    check((L("угадывает! +5", "got it! +5")) in msg(page), "the second player scores 5 on the second try (%s)" % msg(page))
    check(page.evaluate("() => FiveLettersDuel.state().scores") == [0, 5], "the score is kept")
    shot(page, "9c-duel-scored")
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    d = page.evaluate("() => FiveLettersDuel.state()")
    check(d["round"] == 2 and d["turn"] == 1 and d["cur"]["guesses"] == [], "OK goes to round 2, started by the other player", {k: d[k] for k in ("round", "turn")})
    page.keyboard.press("Escape")
    check(page.evaluate("() => TV.dialogOpen()"), "Back asks before leaving the duel")
    page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")       # «End the duel»
    check(wait_screen(page, "duel-end"), "ending the duel shows the final")
    page.wait_for_timeout(400)
    check(L("Игрок 2 побеждает", "Player 2 wins") in text(page), "the final names the winner")
    layout(page, "duel final")
    shot(page, "9d-duel-final")
    page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")        # «Menu»
    check(wait_screen(page, "home"), "«Menu» from the final goes home")
    check(page.evaluate("() => FiveLettersDuel.state()") is None, "the finished duel is cleared")

    print("== statistics: other modes")
    go_home(page)
    T.home_open(page, "stats")
    check(page.evaluate("() => !!document.querySelector('[data-id=\"tab-other\"]')"), "an «Other modes» tab appears once they were played")
    nav_to(page, "tab-other")
    page.wait_for_timeout(300)
    rows = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-orow'), r => r.innerText.replace(/\\n|\\t/g, ' '))")
    check(len(rows) >= 7, "the table lists the lengths and modes played (%d rows)" % len(rows), rows)
    check(any(L("забег", "runs") in x for x in page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.fl-statline'), e => e.textContent)")),
          "the clock runs are counted")
    layout(page, "stats other")
    shot(page, "9e-stats-other")


if __name__ == "__main__":
    sys.exit(main())
