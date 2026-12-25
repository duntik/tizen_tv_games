#!/usr/bin/env python3
"""«Угадай рисунок» with phones: a real hub on 127.0.0.1:8932 (temporary state), the TV page from file:// driven with
keyboard events only, 4 emulated iPhones (+1 late joiner) drawing with real touch events.

    python3 tests/test_party.py

Covers: lobby + QR, the artist's word choice, the word never in the TV DOM before the reveal, live strokes on the TV
while the artist draws, guess matching (wrong / close / typo / ё and capitals), the guess feed hiding right answers,
scoring by speed + first-guesser bonus + artist points, early end when everybody guessed, a turn that times out,
letter hints, a phone reload mid-drawing (strokes come back), a TV reload mid-drawing (resume, strokes fetched from
the hub), a late joiner, skipping a turn from the remote, the result screen with podium and gallery, «Ещё раз»,
focus walks, no text under 28 px, nothing outside the stage, no console errors.
"""
import re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright


def st(tv, expr):
    return tv.evaluate("() => { const G = RisoApp.state(), L = RisoApp.live(); return (%s); }" % expr)


def tv_html(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage').innerHTML")


def word_in(html, w):
    return re.search(r"(?<![а-яёa-z])" + re.escape(w.lower()) + r"(?![а-яёa-z])", html.lower()) is not None


def typo(word):
    """one letter missing (a forgiven typo for words of 5+ letters)"""
    w = word.split("|")[0]
    letters = re.sub(r"[^А-Яа-яЁё]", "", w)
    if len(letters) >= 5:
        i = len(w) // 2
        while not re.match(r"[А-Яа-яЁё]", w[i]):
            i += 1
        return w[:i] + w[i + 1:]
    return w


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            tv = open_tv(browser)
            check(wait(lambda: st(tv, "RisoApp.hub().code") and "Хаб на связи" in tv.inner_text(".hub-chip")), "home: the hub is found")
            shot(tv, "01-home")
            explore(tv, "home")
            check(not small_text(tv), "home: no text under 28 px")
            check(not overflow(tv), "home: nothing outside the stage")

            ok(tv, "mode-classic")
            check(wait(lambda: screen(tv) == "lobby"), "OK on «Угадай рисунок» opens the lobby")
            code = wait(lambda: st(tv, "RisoApp.hub().code"))
            check(wait(lambda: tv.query_selector(".join-qr svg")) and tv.inner_text(".join-code") == code, "lobby shows the QR and the room code")
            shot(tv, "02-lobby-empty")
            phones = [Phone(browser, code, n) for n in ["Аня", "Борис", "Вика", "Гоша"]]
            check(wait(lambda: len(tv.query_selector_all(".pchip")) == 4), "four phones joined the lobby")
            check(wait(lambda: all(p.has("Ты в игре") for p in phones)), "phones wait in the lobby view")
            shot(tv, "03-lobby-players")
            phones[0].shot("p01-lobby")
            explore(tv, "lobby")
            check(not small_text(tv), "lobby: no text under 28 px")
            ok(tv, "set")
            check("детские" in tv.inner_text("[data-id=set]"), "OK on «Слова» switches to the kids' words")
            ok(tv, "set"); ok(tv, "set")
            check("обычные" in tv.inner_text("[data-id=set]"), "…and back to the usual ones")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "play"), "«Начать игру» starts the game")
            by_id = {}
            for p in phones:
                by_id[st(tv, "Object.keys(G.P).filter(k => G.P[k].name === %r)[0]" % p.name)] = p
            check(st(tv, "G.turnsTotal") == 4, "one round = four turns")

            def artist():
                return by_id[st(tv, "G.turn.artist")]

            def phase():
                return st(tv, "G.turn ? G.turn.phase : null")

            def turn_no():
                return st(tv, "G.turn.no")

            def guessers():
                a = artist()
                return [p for p in phones if p is not a and p.name in st(tv, "G.seq.map(k => G.P[k].name)")]

            # ---------------------------------------------------------- turn 1: everybody guesses
            check(wait(lambda: phase() == "choose"), "turn 1: the artist chooses a word")
            a = artist()
            check(wait(lambda: len(a.page.query_selector_all(".opts .btn")) == 3), "the artist gets three words on the phone")
            choices = [b.inner_text() for b in a.page.query_selector_all(".opts .btn")]
            check(not any(word_in(tv_html(tv), c) for c in choices), "none of the three words is on the TV")
            check(wait(lambda: all(p.has("выбирает слово") for p in phones if p is not a)), "the others see «… выбирает слово»")
            shot(tv, "04-choose")
            a.shot("p02-choose")
            a.tap_option(1)
            check(wait(lambda: phase() == "draw"), "picking a word starts the drawing")
            word = st(tv, "G.turn.word")
            shown = word.split("|")[0]
            check(shown == choices[1], "the TV took the picked word")
            check(wait(lambda: a.canvas()), "the artist's phone shows the canvas")
            check(a.page.inner_text(".dhead .dword") == shown, "with the word above it")
            check(not word_in(tv_html(tv), shown), "the word is not in the TV DOM while drawing")
            a.circle(.5, .45, .25)
            a.line(.2, .85, .8, .85)
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 2, 5),
                  "both strokes appear on the TV while the artist is still drawing")
            hub_pts = wait(lambda: st(tv, "L.strokes[G.turn.artist].reduce((n, s) => n + s.p.length / 4, 0)"))
            check(hub_pts and hub_pts > 20, "the TV holds %s points of the drawing" % hub_pts)
            check(not small_text(tv), "play: no text under 28 px")
            g = guessers()
            check(wait(lambda: all(p.page.query_selector("#view input.input") for p in g)), "guessers get a text field")
            g[0].guess("абракадабра")
            check(wait(lambda: "абракадабра" in tv.inner_text(".feed")), "a wrong guess shows in the feed")
            g[1].guess(shown.upper().replace("Е", "Ё") if "Е" in shown.upper() else shown.upper())
            check(wait(lambda: "угадывает" in tv.inner_text(".feed")), "capitals / ё still count as right")
            check(not word_in(tv.inner_text(".feed"), shown), "the feed hides the right answer")
            check(wait(lambda: g[1].has("Угадано")), "the guesser's phone says «Угадано!»")
            check(not word_in(tv_html(tv), shown), "…and the word is still not on the TV")
            shot(tv, "05-drawing")
            a.shot("p03-drawing")
            g[0].shot("p04-guess")
            g[1].shot("p05-guessed")
            g[0].guess(typo(shown))
            check(wait(lambda: g[0].has("Угадано")), "a small typo is forgiven (%s → %s)" % (shown, typo(shown)))
            g[2].guess(shown.lower())
            check(wait(lambda: phase() == "reveal", 6), "everybody guessed: the turn ends early")
            s1 = st(tv, "G.turn.guessed[%r].pts" % [k for k, v in by_id.items() if v is g[1]][0])
            s0 = st(tv, "G.turn.guessed[%r].pts" % [k for k, v in by_id.items() if v is g[0]][0])
            check(s1 >= 100 + 50 and s1 > s0, "the first guesser gets the bonus (%d > %d)" % (s1, s0))
            check(st(tv, "G.turn.artistPts") == 3 * 40 + 60, "the artist gets 40 per guesser + 60 when all got it")
            check(wait(lambda: shown in tv.inner_text(".overlay-word")), "the reveal shows the word on the TV")
            check(wait(lambda: a.has("Это было")), "phones show «Это было: …»")
            shot(tv, "06-reveal")
            g[2].shot("p06-reveal")

            # ---------------------------------------------------------- turn 2: nobody guesses, time runs out, hints
            check(wait(lambda: turn_no() == 1 and phase() == "choose", 10), "turn 2 starts by itself after the reveal")
            a = artist()
            check(wait(lambda: phase() == "draw", 30), "no choice within the time: the first word is taken")
            word = st(tv, "G.turn.word"); shown = word.split("|")[0]
            check(wait(lambda: a.canvas()), "turn 2: canvas on the new artist's phone")
            a.line(.1, .1, .9, .9)
            for p in guessers():
                p.guess("неточно")
            if st(tv, "Riso.letterCount(G.turn.word)") >= 4:
                check(wait(lambda: st(tv, "G.turn.open.length") >= 1, 25), "a letter hint opens with time (%s)" % shown)
                check(wait(lambda: tv.query_selector(".mask-cell.is-open")), "the open letter is on the TV")
            check(wait(lambda: phase() == "reveal", 40), "turn 2: the time runs out")
            check(st(tv, "G.turn.artistPts") == 0, "nobody guessed: the artist gets nothing")

            # ---------------------------------------------------------- turn 3: phone reload, TV reload, late joiner
            check(wait(lambda: turn_no() == 2 and phase() == "choose", 10), "turn 3")
            a = artist()
            wait(lambda: a.page.query_selector(".opts .btn"))
            a.tap_option(0)
            check(wait(lambda: phase() == "draw" and a.canvas()), "turn 3: drawing")
            word = st(tv, "G.turn.word"); shown = word.split("|")[0]
            a.circle(.3, .3, .15)
            wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 1)
            a.page.reload()
            check(wait(lambda: a.canvas(), 10), "the artist's phone reloads straight back to the canvas")
            a.page.wait_for_timeout(300)
            inked = a.page.evaluate("() => { const c = document.querySelector('.dpaper canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] < 120) n++; return n; }")
            check(inked > 30, "…with the stroke drawn before the reload")
            a.circle(.7, .3, .15)
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 2), "drawing goes on after the phone reload")
            tv.reload()
            check(wait(lambda: tv.query_selector(".resume"), 8), "TV reload: home offers «Продолжить игру»")
            shot(tv, "07-home-resume")
            check(focus_id(tv) == "resume", "…and focuses it")
            tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "play"), "the game resumes on the TV")
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 2, 6), "the drawing so far comes back from the hub")
            a.line(.2, .8, .8, .8)
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 3, 6), "new strokes keep arriving after the TV reload")
            late = Phone(browser, code, "Дима")
            check(wait(lambda: late.page.query_selector("#view input.input"), 8), "a late joiner can guess right away")
            check(wait(lambda: "Дима" in tv.inner_text(".board")), "the late joiner is on the scoreboard")
            late.guess(shown)
            check(wait(lambda: late.has("Угадано")), "the late joiner guesses")
            for p in guessers():
                if p is not late:
                    p.guess(shown)
            check(wait(lambda: phase() == "reveal", 8), "turn 3 over")
            phones.append(late)

            # ---------------------------------------------------------- turn 4: skipped from the remote
            check(wait(lambda: turn_no() == 3 and phase() == "choose", 10), "turn 4")
            a = artist()
            wait(lambda: a.page.query_selector(".opts .btn"))
            a.tap_option(2)
            check(wait(lambda: phase() == "draw"), "turn 4: drawing")
            check(wait(lambda: focus_id(tv) == "hint"), "while drawing the remote's focus rests on «Подсказка», not on skip")
            before = st(tv, "G.turn.open.length")
            tv.keyboard.press("Enter")
            check(wait(lambda: st(tv, "G.turn.open.length") == before + 1), "OK on «Подсказка» opens a letter")
            check(wait(lambda: tv.query_selector(".mask-cell.is-open")), "the open letter is shown on the TV")
            explore(tv, "play")
            ok(tv, "skip")
            check(tv.evaluate("TV.dialogOpen()"), "skipping asks first")
            shot(tv, "08-skip-dialog")
            dialog_pick(tv, "Пропустить")
            check(wait(lambda: phase() == "reveal"), "the turn is skipped")
            tv.keyboard.press("Enter")       # «Дальше» on the reveal
            check(wait(lambda: screen(tv) == "result", 8), "after the last turn: results")
            shot(tv, "09-result")
            check(len(tv.query_selector_all(".gal-cell")) == 4, "the gallery shows the four drawings")
            names = [e.inner_text() for e in tv.query_selector_all(".podium-name")]
            scores = st(tv, "Object.keys(G.P).map(k => G.P[k].score).sort((a, b) => b - a)")
            check(tv.inner_text(".podium-row.is-win .podium-name") == names[0] and len(names) == 5, "podium lists all five, the winner first")
            pod = [int(re.sub(r"\D", "", e.inner_text())) for e in tv.query_selector_all(".podium-pts")]
            check(pod == sorted(pod, reverse=True) and pod[0] == scores[0], "podium sorted by score")
            check(wait(lambda: all(p.has("место") for p in phones)), "every phone shows its place")
            phones[0].shot("p07-over")
            check(not small_text(tv), "result: no text under 28 px")
            check(not overflow(tv), "result: nothing outside the stage")
            explore(tv, "result")
            ok(tv, "again")
            check(wait(lambda: screen(tv) == "lobby") and len(tv.query_selector_all(".pchip")) == 5, "«Ещё раз» returns to the lobby with everybody")
            check(wait(lambda: all(p.has("Ты в игре") for p in phones)), "phones are back in the lobby view")
            tv.keyboard.press("Escape")
            check(wait(lambda: screen(tv) == "home"), "Back from the lobby goes home")
            check(not errors, "no console errors: %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
