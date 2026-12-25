#!/usr/bin/env python3
"""Hints and scores of «5 букв» (0.3.0). Keyboard only, colour keys through TV.press.

    python3 tests/test_hints.py      # data checks + browser checks, writes shots/8x-*.png

Reuses the focus walker and helpers of tests/test_game.py.
"""
import datetime
import json
import random
import re
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T  # noqa: E402
from helpers import ROOT, focus_id, goto_key, screen, shot, type_word  # noqa: E402

check, explore, store, home_open, board = T.check, T.explore, T.store, T.home_open, T.board
KIT = ROOT.parent / "kit"
BASE = [600, 500, 400, 300, 200, 100]
COST = [0, 100, 250, 450]
FEB = datetime.datetime(2027, 2, 10, 18, 0, 0)        # outside the New Year season: plain home screen
DEC = datetime.datetime(2026, 12, 24, 18, 0, 0)


def norm(s):
    return s.lower().replace("ё", "е")


def root_problem(word, a):
    w, x = norm(word), norm(a)
    if any(t[:3] == w[:3] for t in re.split(r"[\s\-]+", x) if len(t) >= 3):
        return "first three letters"
    for i in range(len(w) - 3):
        if w[i:i + 4] in x:
            return "shared root"
    return None


BLOCK = ["пиво", "водк", "вино", "алкогол", "сигарет", "наркот", "убий", "убит", "труп", "секс", "казино", "дерьм"]


# ------------------------------------------------------------------ data
def data_checks():
    print("== hint data")
    src = (ROOT / "src" / "words-hints.js").read_text(encoding="utf-8")
    H = json.loads(src[src.index("{"):src.rindex("}") + 1])
    answers = (ROOT / "tools" / "words" / "answers.txt").read_text(encoding="utf-8").split()
    xs = (ROOT / "src" / "words-xmas.js").read_text(encoding="utf-8")
    xmas = json.loads(xs[xs.index("{"):xs.rindex("}") + 1])["words"]

    for label, words, table, cats in (("answers", answers, H["words"], H["cats"]), ("New Year", xmas, H["xmas"], H["xcats"])):
        check(set(table) == set(words), "%s: every word has hints and nothing else (%d/%d)" % (label, len(table), len(words)))
        bad_cat, few, dup, overlap, long_, rude = [], [], [], [], [], []
        for w in words:
            parts = table[w].split("|")
            cat, assoc = parts[0], parts[1:]
            if cat not in cats:
                bad_cat.append(w)
            if not 2 <= len(assoc) <= 3:
                few.append(w)
            if len(set(map(norm, assoc))) != len(assoc):
                dup.append(w)
            for a in assoc:
                if root_problem(w, a) or norm(w) in norm(a):
                    overlap.append((w, a))
                if len(a) > 16 or not a.strip():
                    long_.append((w, a))
                if any(b in norm(a) for b in BLOCK):
                    rude.append((w, a))
        check(not bad_cat, "%s: every word has a known category %s" % (label, bad_cat[:5]))
        check(not few, "%s: 2–3 associations per word %s" % (label, few[:5]))
        check(not dup, "%s: no repeated association within a word %s" % (label, dup[:5]))
        check(not overlap, "%s: no association shares the root / first three letters with the word %s" % (label, overlap[:5]))
        check(not long_, "%s: associations are 1–16 characters (fit the card) %s" % (label, long_[:5]))
        check(not rude, "%s: no alcohol / smoking / drugs / violence in associations %s" % (label, rude[:5]))
        used = {}
        for w in words:
            used[table[w].split("|")[0]] = used.get(table[w].split("|")[0], 0) + 1
        check(set(used) == set(cats), "%s: every category is used (%d categories)" % (label, len(cats)))
        biggest = max(used.values())
        check(biggest <= 0.15 * len(words) or label == "New Year", "%s: no category holds more than 15%% of the words (max %d)" % (label, biggest))
        n3 = sum(1 for w in words if len(table[w].split("|")) == 4)
        print("      %s: %d words, %d categories, %d with three associations" % (label, len(words), len(cats), n3))
    # the text sources and the generated file agree (tools/make_data.py was run)
    for name, key in (("hints.txt", "words"), ("hints-xmas.txt", "xmas")):
        rows = {}
        for line in (ROOT / "tools" / "words" / name).read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                w, c, a = line.split("|")
                assert w not in rows, "%s: %s listed twice" % (name, w)
                rows[w] = "|".join([c] + [x.strip() for x in a.split(",")])
        check(rows == H[key], "%s matches src/words-hints.js (run tools/make_data.py after editing)" % name)
    return H


# ------------------------------------------------------------------ browser helpers
def small_text(page, scope="TV.current().root"):
    return page.evaluate("""() => {
      const bad = [];
      const roots = [%s].concat(Array.prototype.slice.call(document.querySelectorAll('.tv-dialog')));
      roots.forEach(root => root.querySelectorAll('*').forEach(el => {
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (!own) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 28) bad.push(el.className + ':' + fs + ':' + el.textContent.trim().slice(0, 20));
      }));
      return bad;
    }""" % scope)


def hint_cards(page):
    return page.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('.fl-hints .fl-hint'), c =>
        [c.querySelector('.fl-hint-label').textContent, c.querySelector('.fl-hint-value').textContent])""")


def layout_ok(page):
    """the hint panel fits its column, no value is cut, and it stays above the keyboard"""
    return page.evaluate("""() => {
      const box = document.querySelector('.fl-hints'), st = document.querySelector('.fl-status');
      const kb = document.querySelector('.fl-kb').getBoundingClientRect();
      const cut = Array.prototype.filter.call(document.querySelectorAll('.fl-hint-value'), v => v.scrollWidth > v.clientWidth + 1);
      const b = box.getBoundingClientRect();
      const hint = document.querySelector('[data-id="k-hint"]');
      const row = hint ? hint.parentNode.getBoundingClientRect() : null;
      return { fits: box.scrollWidth <= st.clientWidth + 1, cut: cut.length, above: !b.height || b.bottom <= kb.top - 8,
               rowFits: !row || hint.getBoundingClientRect().right <= row.right + 1 };
    }""")


def set_game(page, mode, g):
    page.evaluate("(a) => localStorage.setItem('tv.five-letters.' + a[0], JSON.stringify(a[1]))", [mode, g])


def reload(page):
    page.reload()
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(500)


def dialog_title(page):
    return page.evaluate("() => { const t = document.querySelector('.tv-dialog-title'); return t ? t.textContent : null; }")


def open_hint_by_key(page, how="ok"):
    """Ask for the next hint and confirm it. how = 'ok' (arrows to «Подсказка» + OK) or 'yellow'."""
    if how == "ok":
        goto_key(page, "k-hint")
        page.keyboard.press("Enter")
    else:
        page.evaluate("() => TV.press(TV.KEY.YELLOW)")
    check(page.evaluate("() => TV.dialogOpen()"), "hint asks before opening (%s)" % how)
    page.keyboard.press("Enter")        # «Открыть» has the focus
    page.wait_for_timeout(350)


def found_letters(guesses, target):
    found, green = set(), set()
    for g in guesses:
        m = T.py_evaluate(g, target)
        for i in range(5):
            if m[i] != "a":
                found.add(g[i])
            if m[i] == "c":
                green.add(i)
    return found, green


# ------------------------------------------------------------------ main
def main():
    H = data_checks()
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)

    print("== ES5")
    js = "const acorn = require('/opt/npm-tools/node_modules/acorn'); const fs = require('fs'); let bad = 0;" \
         "for (const f of process.argv.slice(1)) { try { acorn.parse(fs.readFileSync(f, 'utf8'), {ecmaVersion: 5}); }" \
         " catch (e) { bad++; console.log(f + ': ' + e.message); } } process.exit(bad ? 1 : 0);"
    files = [str(ROOT / "src" / f) for f in ("game.js", "words-hints.js", "words-xmas.js", "words-answers.js", "words-guesses.js")]
    out = subprocess.run(["node", "-e", js] + files, capture_output=True, text=True)
    check(out.returncode == 0, "ES5 (acorn ecmaVersion 5): game.js and all data files %s" % out.stdout.strip())

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ============================================================ scoring
        print("== scoring rules")
        ctx, page = T.new_page(browser, FEB)
        for n in range(1, 7):
            for k in range(4):
                want = max(50, BASE[n - 1] - COST[k])
                got = page.evaluate("(a) => FiveLetters.score(true, a[0], a[1])", [n, k])
                check(got == want, "win on attempt %d with %d hints = %d points (got %s)" % (n, k, want, got))
        check(page.evaluate("() => [0,1,2,3].every(k => FiveLetters.score(false, 6, k) === 0)"), "a loss scores 0 whatever the hints")

        # ============================================================ letter hint, many boards
        print("== letter hint against the board")
        words = page.evaluate("() => FiveLetters.answers.map(FiveLetters.norm)")
        rnd = random.Random(5)
        cases = []
        for _ in range(400):
            t = rnd.choice(words)
            cases.append([t, [rnd.choice(words) for _ in range(rnd.randint(0, 5))]])
        cases.append(["кошка", ["акшок", "шокак"]])          # every letter already found
        cases.append(["атака", ["такаа"]])
        got = page.evaluate("(cs) => cs.map(c => FiveLetters.letterHint(c[0], c[1]))", cases)
        wrong = []
        for (t, gs), h in zip(cases, got):
            found, green = found_letters(gs, t)
            unfound = set(t) - found
            if unfound:
                if "pos" in h or h["v"] not in unfound:
                    wrong.append((t, gs, h))
            elif "pos" not in h or t[h["pos"]] != h["v"] or (h["pos"] in green and len(green) < 5):
                wrong.append((t, gs, h))
        check(not wrong, "letter hint: an unfound letter of the word, or a not-yet-green position when all are found (%d boards) %s" % (len(cases), wrong[:2]))
        check("pos" in got[-2] and got[-2]["v"] == "кошка"[got[-2]["pos"]], "all letters of «кошка» found → a position is revealed instead (%s)" % got[-2])

        # ============================================================ free game: open all three hints
        print("== three hints in free play")
        target = "каток"
        g0 = {"answer": target, "guesses": ["поезд", "сосна"], "status": "playing"}       # saved by 0.2.0: no "hints"
        set_game(page, "free", g0)
        home_open(page, "free")
        check(screen(page) == "game", "free game opens")
        check(page.evaluate("() => !!document.querySelector('[data-id=\"k-hint\"]')"), "«Подсказка» key next to «Стереть» and «Проверить»")
        row = page.evaluate("() => Array.prototype.map.call(document.querySelector('[data-id=\"k-hint\"]').parentNode.children, k => k.getAttribute('data-id'))")
        check(row == ["k-del", "k-go", "k-hint"], "action row: Стереть · Проверить · Подсказка (%s)" % row)
        foot = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.tv-hint'), h => h.textContent + '|' + h.querySelector('.tv-kbd').className)")
        check(any(f.startswith("Cподсказка|") and "tv-kbd--yellow" in f for f in foot), "key-hints footer shows the yellow C = подсказка (%s)" % foot[-1:])
        check(store(page, "free").get("hints") in (None, []), "an old save without hints loads as 0 hints")
        check(page.evaluate("() => getComputedStyle(document.querySelector('.fl-legend')).display") != "none", "no hints yet: the colour legend is shown")
        shot(page, "80-game-hints-0")
        known = explore(page, "game keyboard with hint key")
        check(len(known) == 35, "32 letters + Стереть + Проверить + Подсказка are focusable (%d)" % len(known))
        goto_key(page, "k-go")
        page.keyboard.press("ArrowRight")
        check(focus_id(page) == "k-hint", "Right from «Проверить» reaches «Подсказка»")
        page.keyboard.press("ArrowRight")
        check(focus_id(page) == "k-del", "the action row wraps")
        goto_key(page, "k-ъ")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown")
        check(focus_id(page) == "k-hint", "Down from the right edge of the keyboard lands on «Подсказка»")
        page.keyboard.press("ArrowUp")
        check(focus_id(page) == "k-ю", "…and Up goes back into the letters (%s)" % focus_id(page))

        # the confirmation can be refused in two ways
        goto_key(page, "k-hint")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.dialogOpen()"), "OK on «Подсказка» asks first")
        t1 = dialog_title(page)
        check(t1 == "Подсказка 1 из 3 · −100 очков", "dialog names the tier and the price (%s)" % t1)
        txt = page.evaluate("() => document.querySelector('.tv-dialog-text').textContent")
        check("300 очков вместо 400" in txt, "dialog says what a win from this attempt is worth (%s)" % txt)
        shot(page, "81-hint-dialog")
        check(not small_text(page), "hint dialog: no text under 28 px %s" % small_text(page))
        explore(page, "hint dialog")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()") and (store(page, "free").get("hints") or []) == [], "Back closes the dialog, nothing opened")
        check(focus_id(page) == "k-hint", "focus returns to «Подсказка»")
        page.keyboard.press("Enter"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check((store(page, "free").get("hints") or []) == [] and not page.evaluate("() => TV.dialogOpen()"), "«Не надо» opens nothing")

        # tier 1: category
        open_hint_by_key(page, "ok")
        hs = store(page, "free")["hints"]
        cat = H["cats"][H["words"][target].split("|")[0]]
        check(len(hs) == 1 and hs[0] == {"t": "cat", "v": cat}, "hint 1 is the category «%s» (%s)" % (cat, hs))
        check(hint_cards(page) == [["1 · Категория", cat]], "the hint panel shows the category card %s" % hint_cards(page))
        check(page.evaluate("() => getComputedStyle(document.querySelector('.fl-legend')).display") == "none", "with a hint the panel takes the legend's place")
        check("−100" in T.msg(page), "status line: «%s»" % T.msg(page))
        shot(page, "82-game-hints-1")
        lo = layout_ok(page)
        check(lo["fits"] and not lo["cut"] and lo["above"] and lo["rowFits"], "1 hint: panel fits, nothing cut, above the keyboard %s" % lo)

        # tier 2: association, through the yellow key from a letter key
        goto_key(page, "k-р")
        open_hint_by_key(page, "yellow")
        hs = store(page, "free")["hints"]
        assoc = H["words"][target].split("|")[1:]
        check(len(hs) == 2 and hs[1]["t"] == "assoc" and hs[1]["v"] in assoc, "hint 2 is one of the word's associations (%s in %s)" % (hs[1], assoc))
        check(focus_id(page) == "k-р", "after the dialog the focus is back on the letter it left")
        check(hint_cards(page)[1][0] == "2 · Ассоциация", "second card: association")
        shot(page, "83-game-hints-2")

        # tier 3: letter, checked against the board
        type_word(page, "кошка")
        page.wait_for_timeout(1100)
        gs = store(page, "free")["guesses"]
        found, _ = found_letters(gs, target)
        title = None
        page.evaluate("() => TV.press(TV.KEY.YELLOW)")
        title = dialog_title(page)
        check(title == "Подсказка 3 из 3 · −200 очков", "third dialog: «%s»" % title)
        page.keyboard.press("Enter")
        page.wait_for_timeout(350)
        hs = store(page, "free")["hints"]
        unfound = set(target) - found
        check(hs[2]["t"] == "letter" and hs[2]["v"] in unfound and "pos" not in hs[2],
              "hint 3 is a letter of «%s» not yet on the board (%s, unfound %s)" % (target, hs[2], sorted(unfound)))
        check(page.evaluate("(c) => document.querySelector('[data-id=\"k-' + c + '\"]').classList.contains('is-hinted')", hs[2]["v"]),
              "the hinted letter is marked on the keyboard")
        check(hint_cards(page)[2] == ["3 · Буква", "Есть «%s»" % hs[2]["v"].upper()], "third card: %s" % hint_cards(page)[2])
        check(page.evaluate("() => document.querySelector('[data-id=\"k-hint\"]').classList.contains('is-spent')"), "«Подсказка» looks spent after three")
        shot(page, "84-game-hints-3")
        lo = layout_ok(page)
        check(lo["fits"] and not lo["cut"] and lo["above"], "3 hints: panel fits, nothing cut, above the keyboard %s" % lo)
        check(not small_text(page), "game with 3 hints: no text under 28 px %s" % small_text(page))
        page.evaluate("() => TV.press(TV.KEY.YELLOW)")
        check(not page.evaluate("() => TV.dialogOpen()") and len(store(page, "free")["hints"]) == 3, "a fourth hint does not exist")
        check(T.msg(page) == "Все три подсказки уже открыты", "…and the status line says so")

        # persistence
        saved = store(page, "free")["hints"]
        page.keyboard.press("Escape")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")     # «В меню»
        reload(page)
        home_open(page, "free")
        check(store(page, "free")["hints"] == saved, "reload: the same three hints are kept")
        check(len(hint_cards(page)) == 3 and hint_cards(page)[1][1].lower() == saved[1]["v"].lower(), "reload: the panel shows them again")
        check(page.evaluate("(c) => document.querySelector('[data-id=\"k-' + c + '\"]').classList.contains('is-hinted')", saved[2]["v"]), "reload: keyboard mark kept")

        # win with three hints: 300 for the 4th attempt − 450 → floor 50
        type_word(page, target)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        num = page.evaluate("() => TV.current().root.querySelector('.fl-score-num b').textContent")
        check(num == "50", "win on attempt 4 with 3 hints scores the floor of 50 (%s)" % num)
        why = page.evaluate("() => TV.current().root.querySelector('.fl-score-why').textContent")
        check("300 очков за 4-ю попытку" in why and "−250 за подсказки" in why and "С подсказками: 3" in why,
              "result explains the score and shows the badge (%s)" % why)
        shot(page, "86-result-hints")
        check(not small_text(page), "result with hints: no text under 28 px %s" % small_text(page))
        st = store(page, "stats")["free"]
        check(st["v"] == 2 and st["points"] == 50 and st["top"] == 50 and st["wins"] == 1 and st["clean"] == 0 and st["cleanStreak"] == 0,
              "stats: 50 points, best 50, a win but not a win without hints (%s)" % {k: st[k] for k in ("points", "top", "clean", "cleanStreak")})
        explore(page, "result (hints)")

        # win without hints: badge, clean counters
        page.keyboard.press("Enter")                                             # «Ещё слово»
        t2 = norm(store(page, "free")["answer"])
        type_word(page, t2)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        why = page.evaluate("() => TV.current().root.querySelector('.fl-score-why').textContent")
        check(page.evaluate("() => TV.current().root.querySelector('.fl-score-num b').textContent") == "600" and "Без подсказок" in why,
              "first-attempt win without hints: 600 points, badge «Без подсказок»")
        st = store(page, "stats")["free"]
        check(st["points"] == 650 and st["top"] == 600 and st["clean"] == 1 and st["cleanStreak"] == 1 and st["streak"] == 2,
              "stats: points add up, best 600, one win without hints, streaks %s/%s" % (st["streak"], st["cleanStreak"]))
        page.keyboard.press("Escape")

        # position variant through the UI: every letter of «кошка» already found
        set_game(page, "free", {"answer": "кошка", "guesses": ["шокак"], "status": "playing",
                                "hints": [{"t": "cat", "v": "Животное"}, {"t": "assoc", "v": "мышь"}]})
        home_open(page, "free")
        open_hint_by_key(page, "yellow")
        h = store(page, "free")["hints"][2]
        check("pos" in h and "кошка"[h["pos"]] == h["v"], "all letters found: hint 3 names a position (%s)" % h)
        lab = hint_cards(page)[2]
        check(lab[0] == "3 · Буква на месте" and lab[1] == "«%s» — %d-я" % (h["v"].upper(), h["pos"] + 1), "position card: %s" % lab)
        shot(page, "85-game-letter-position")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")

        # at the last attempt the floor makes a further hint free: the dialog says so instead of "50 instead of 50"
        set_game(page, "free", {"answer": "кошка", "guesses": ["поезд", "сосна", "песня", "туман", "лодка"], "status": "playing",
                                "hints": [{"t": "cat", "v": "Животное"}]})
        home_open(page, "free")
        page.evaluate("() => TV.press(TV.KEY.YELLOW)")
        txt = page.evaluate("() => document.querySelector('.tv-dialog-text').textContent")
        check("не повлияет" in txt and "50" in txt, "last attempt, floor reached: the dialog explains the hint costs nothing more (%s)" % txt)
        page.keyboard.press("Escape")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")

        # out-of-order or broken hints in a save are dropped from the first bad one
        set_game(page, "free", {"answer": "кошка", "guesses": [], "status": "playing", "hints": [{"t": "assoc", "v": "мышь"}]})
        home_open(page, "free")
        check(hint_cards(page) == [], "a save whose first hint is not the category is ignored (order is enforced)")
        set_game(page, "free", {"answer": "кошка", "guesses": [], "status": "playing", "hints": [{"t": "cat", "v": "Животное"}, {"t": "letter", "v": "к"}]})
        page.keyboard.press("Escape")
        home_open(page, "free")
        check(len(hint_cards(page)) == 1, "category then letter (skipping the association) keeps only the category")
        page.keyboard.press("Escape")

        # worst-case card widths: longest category + longest association + a position card
        longest_cat = max(list(H["cats"].values()) + list(H["xcats"].values()), key=len)
        longest_as = max((a for v in list(H["words"].values()) + list(H["xmas"].values()) for a in v.split("|")[1:]), key=len)
        set_game(page, "free", {"answer": "рупор", "guesses": ["поезд"], "status": "playing",
                                "hints": [{"t": "cat", "v": longest_cat}, {"t": "assoc", "v": longest_as}, {"t": "letter", "v": "р", "pos": 2}]})
        home_open(page, "free")
        lo = layout_ok(page)
        check(lo["fits"] and not lo["cut"], "longest texts («%s», «%s», a position) still fit %s" % (longest_cat, longest_as, lo))
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")

        # ============================================================ stats migration from 0.2.0
        print("== statistics: migration and screen")
        old = {"daily": {"played": 3, "wins": 2, "streak": 1, "best": 2, "dist": [0, 0, 1, 1, 0, 0], "lastWinDay": 405},
               "free": {"played": 12, "wins": 10, "streak": 3, "best": 5, "dist": [0, 1, 3, 4, 2, 0], "lastWinDay": None}}
        page.evaluate("(s) => localStorage.setItem('tv.five-letters.stats', JSON.stringify(s))", old)
        reload(page)
        home_open(page, "stats")
        page.keyboard.press("ArrowDown")              # free tab
        lines = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-statline'), l => l.textContent)")
        check(lines[0] == "Очки: 275 в среднем за игру · лучший счёт 500", "old free stats: average (500+3·400+4·300+2·200)/12 = 275, best 500 (%s)" % lines[0])
        check(lines[1] == "Без подсказок: 10 побед · серия 3 · рекорд 5", "old wins count as wins without hints, streaks carried over (%s)" % lines[1])
        shot(page, "88-stats-scores")
        check(not small_text(page), "stats: no text under 28 px %s" % small_text(page))
        explore(page, "stats with score lines")
        page.keyboard.press("Escape")
        # recording a new game upgrades the save without losing the old numbers
        set_game(page, "free", {"answer": "кошка", "guesses": [], "status": "playing"})
        home_open(page, "free")
        type_word(page, "кошка")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        st = store(page, "stats")
        check(st["free"]["v"] == 2 and st["free"]["played"] == 13 and st["free"]["points"] == 3300 + 600 and st["free"]["top"] == 600,
              "after one more game: v2, 13 played, points 3300 + 600, best 600")
        check(st["free"]["clean"] == 11 and st["free"]["cleanStreak"] == 4 and st["free"]["cleanBest"] == 5, "clean wins 11, clean streak 4, record 5")
        check(st["daily"]["v"] == 2 and st["daily"]["points"] == 700 and st["daily"]["lastCleanDay"] == 405, "daily stats migrated too (700 points, last clean day kept)")
        page.keyboard.press("Escape")
        page.evaluate("() => localStorage.removeItem('tv.five-letters.stats')")

        # ============================================================ daily: badge
        print("== daily with a hint")
        day_word = page.evaluate("() => FiveLetters.norm(FiveLetters.dailyWord(TV.dayNumber()))")
        home_open(page, "daily")
        wr = T.wrong_words(page, day_word, 1)[0]
        type_word(page, wr)
        page.wait_for_timeout(1100)
        open_hint_by_key(page, "yellow")
        check(len(store(page, "daily")["hints"]) == 1, "daily: the hint is saved with the day's game")
        type_word(page, day_word)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        why = page.evaluate("() => TV.current().root.querySelector('.fl-score-why').textContent")
        check("С подсказками: 1" in why and page.evaluate("() => TV.current().root.querySelector('.fl-score-num b').textContent") == "400",
              "daily result: 500 − 100 = 400 points and the badge «С подсказками: 1» (%s)" % why)
        shot(page, "87-result-daily-hint-badge")
        st = store(page, "stats")["daily"]
        check(st["wins"] == 1 and st["streak"] == 1 and st["clean"] == 0 and st["cleanStreak"] == 0, "daily: the win counts, the no-hints streak does not")
        page.keyboard.press("Escape")
        sub = page.evaluate("() => document.querySelector('.fl-daily .tv-tile-sub').textContent")
        check(sub == "Угадано с 2-й попытки · с подсказками", "home tile remembers the hint (%s)" % sub)
        reload(page)
        home_open(page, "daily")
        check(screen(page) == "result" and "С подсказками: 1" in page.evaluate("() => TV.current().root.querySelector('.fl-badge').textContent"),
              "after a reload the day's result still has the badge")
        page.keyboard.press("Escape")

        # ============================================================ setting off
        print("== setting «Подсказки: выкл»")
        home_open(page, "settings")
        for _ in range(3):
            page.keyboard.press("ArrowDown")
        check(focus_id(page) == "hints", "settings: «Подсказки» row")
        check(page.evaluate("() => TV.focused().querySelector('.tv-btn-note').textContent") == "Включены", "hints are on by default")
        page.keyboard.press("Enter")
        check(store(page, "settings")["hints"] is False, "hints off is persisted")
        shot(page, "89-settings-hints-off")
        check(not small_text(page), "settings: no text under 28 px %s" % small_text(page))
        explore(page, "settings with 8 rows")
        geo = page.evaluate("""() => { const l = TV.current().root.querySelectorAll('.fl-set-list .tv-btn');
            const f = TV.current().root.querySelector('.tv-hints').getBoundingClientRect();
            return [l.length, l[l.length - 1].getBoundingClientRect().bottom, f.top]; }""")
        check(geo[0] == 8 and geo[1] < geo[2] - 8, "8 settings rows (with «Язык») end above the key hints (%s)" % geo)
        page.keyboard.press("Escape")
        set_game(page, "free", {"answer": "кошка", "guesses": [], "status": "playing", "hints": [{"t": "cat", "v": "Животное"}]})
        home_open(page, "free")
        check(not page.evaluate("() => !!document.querySelector('[data-id=\"k-hint\"]')"), "off: no «Подсказка» key")
        check(not any("подсказка" in f for f in page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.tv-hint'), h => h.textContent)")),
              "off: no yellow key in the footer")
        known = explore(page, "game keyboard without hint key")
        check(len(known) == 34, "off: 34 focusables as before (%d)" % len(known))
        page.evaluate("() => TV.press(TV.KEY.YELLOW)")
        check(not page.evaluate("() => TV.dialogOpen()"), "off: the yellow key does nothing")
        check(len(hint_cards(page)) == 1, "off: a hint already paid for in this game stays visible")
        w = page.evaluate("() => document.querySelector('[data-id=\"k-del\"]').getBoundingClientRect().width")
        check(abs(w - 519) < 1, "off: «Стереть» and «Проверить» get their old width back (%s)" % w)
        shot(page, "90-game-hints-off")
        page.keyboard.press("Escape")
        home_open(page, "settings")
        for _ in range(3):
            page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter")
        check(store(page, "settings")["hints"] is True, "hints back on")
        page.keyboard.press("Escape")
        home_open(page, "how")
        check("Подсказка" in page.evaluate("() => TV.current().root.querySelector('ol').textContent"), "how-to explains hints")
        check(not small_text(page), "how-to: no text under 28 px")
        shot(page, "91-how-hints")
        page.keyboard.press("Escape")
        ctx.close()

        # ============================================================ New Year words
        print("== New Year mode")
        ctx, page = T.new_page(browser, DEC)
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"xmas\"]'))")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "festive game opens")
        xw = store(page, "xmas")["answer"]
        open_hint_by_key(page, "yellow")
        open_hint_by_key(page, "yellow")
        hs = store(page, "xmas")["hints"]
        parts = H["xmas"][xw].split("|")
        check(hs[0]["v"] == H["xcats"][parts[0]] and hs[0]["v"] in H["xcats"].values(), "festive word: festive category «%s»" % hs[0]["v"])
        check(hs[1]["v"] in parts[1:], "festive word: one of its own associations (%s)" % hs[1]["v"])
        shot(page, "92-game-newyear-hints")
        lo = layout_ok(page)
        check(lo["fits"] and not lo["cut"] and lo["above"], "festive game with hints: layout fits %s" % lo)
        check(not small_text(page), "festive game with hints: no text under 28 px")
        ctx.close()
        browser.close()

    real = [e for e in T.errors if "Scripts may close only the windows" not in e]
    check(not real, "no console errors %s" % real[:3])
    net = [u for u in T.requests if not u.startswith("file://")]
    check(not net, "no network requests %s" % net[:3])
    print("\nALL %d CHECKS PASSED" % len(T.passed))


if __name__ == "__main__":
    main()
