#!/usr/bin/env python3
"""«Кадр» with the remote only: hub (8940) + fake TMDB (8941) for the frames, TV page from file://, keyboard events only.

    python3 tests/test_solo.py

Covers: every screen with a focus walk, text size and overflow checks; «Угадай фильм» (pixel steps, zoom, secrecy of
the right option, speed points, wrong answer, time out, pause freezes the clock), result + record across a reload,
«По кусочкам» (tiles open) with a reload in the middle and resume, «Год выпуска» with the year picker, «По описанию»
(frame at the reveal), the daily game (same films and options for everybody that day, other day other films, replay
without a record), frames that do not load (three films → «Плёнка не крутится» → play by plot), no console errors.
"""
import sys, time, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright


def st(tv, expr):
    return tv.evaluate("() => { const G = KADR.state(), L = KADR.live(); return (%s); }" % expr)


def wait_for(tv, expr, timeout=12):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if st(tv, expr):
                return True
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("timeout waiting for: %s (phase=%s)" % (expr, st(tv, "G && G.phase")))


def tv_text(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage .tv-screen:not([hidden])').innerText")


def look_ok(tv, label):
    bad = small_text(tv)
    check(not bad, "%s: no text under 28px %s" % (label, bad[:3]))
    out = overflow(tv)
    check(not out, "%s: nothing outside the stage %s" % (label, out[:3]))


def secrecy(tv, label):
    """before the reveal the TV DOM must not tell which option is right"""
    info = st(tv, "({c: G.R.correct, t: KADR.items().concat(KADR.plot()).filter(i => i.id === G.R.id)[0].t, opts: G.R.opts.length})")
    html = tv.evaluate("() => document.querySelector('.tv-stage').innerHTML")
    text = tv_text(tv)
    check(info["opts"] == 4, "%s: four options" % label)
    check(text.count(info["t"]) == 1, "%s: the answer's title appears once (as one of the options)" % label)
    check("opt-right" not in html and "opt-wrong" not in html and "film-cap" not in html, "%s: no reveal classes before the reveal" % label)
    attrs = tv.evaluate("""() => { const out = []; document.querySelectorAll('.tv-stage *').forEach(e => { for (const a of e.attributes) {
        if (/^data-/.test(a.name) && a.name !== 'data-focus' && a.name !== 'data-id' && a.name !== 'data-autofocus' && a.name !== 'data-tid' && a.name !== 'data-hubchip' && a.name !== 'data-frameschip' && a.name !== 'data-screen') out.push(a.name + '=' + a.value); } }); return out; }""")
    check(not attrs, "%s: no data attributes that could carry the answer %s" % (label, attrs[:3]))
    ids = tv.evaluate("() => Array.from(document.querySelectorAll('.opt')).map(e => e.getAttribute('data-id'))")
    check(all(i is None or i.startswith("opt-") for i in ids), "%s: option ids are positions only" % label)
    check(info["t"] not in tv.evaluate("() => Array.from(document.querySelectorAll('img')).map(i => i.alt + i.src).join(' ')"), "%s: no title in image alt/src" % label)


def dialog_pick(tv, label):
    """move to the dialog button with this label using arrows, then OK"""
    for _ in range(8):
        if label in (focus_text(tv) or ""):
            tv.keyboard.press("Enter")
            tv.wait_for_timeout(300)
            return
        before = focus_text(tv)
        tv.keyboard.press("ArrowRight")
        if focus_text(tv) == before:
            tv.keyboard.press("ArrowDown")
    raise AssertionError("no dialog button " + label)


def end_game(tv):
    tv.keyboard.press("Escape"); tv.wait_for_timeout(250)
    dialog_pick(tv, L("Закончить игру", "End the game"))
    dialog_pick(tv, L("Закончить", "End"))


def start_from_lobby(tv, mode_id, rounds=5):
    ok(tv, mode_id)
    tv.wait_for_timeout(400)
    check(screen(tv) == "lobby", "%s → lobby" % mode_id)
    while st(tv, "KADR.state() ? 0 : JSON.parse(localStorage.getItem('tv.kadr.prefs')).rounds") != rounds:
        ok(tv, "opt-rounds")
    ok(tv, "start")
    wait_for(tv, "G && G.phase === 'q'")


def answer_digit(tv, right=True):
    c = st(tv, "G.R.correct")
    k = c if right else (c + 1) % 4
    tv.keyboard.press(str(k + 1))
    wait_for(tv, "G.phase === 'reveal'")


def main():
    tmdb = start_tmdb()
    hub = start_hub()
    wait_pack()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            ctx, tv = tv_page(b, day="2026-07-01")
            attach(tv)
            tv.goto(URL)
            wait_for(tv, "KADR.pack().frames > 100")
            tv.wait_for_timeout(300)

            print("== home and side screens")
            check(screen(tv) == "home", "starts on home")
            check(L("Кадры: ", "Frames: ") in tv_text(tv) and L("Хаб на связи", "Hub connected") in tv_text(tv), "chips: frames count and hub")
            check(L("Новогодн", "Christmas") not in tv_text(tv), "no New Year tile in July")
            shot(tv, "01-home")
            look_ok(tv, "home")
            explore(tv, "home")
            ok(tv, "how"); tv.wait_for_timeout(300)
            shot(tv, "02-how"); look_ok(tv, "how"); explore(tv, "how")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            ok(tv, "prefs"); tv.wait_for_timeout(300)
            shot(tv, "03-prefs"); look_ok(tv, "prefs"); explore(tv, "prefs")
            ok(tv, "hq"); tv.wait_for_timeout(200)
            check(tv.evaluate("() => localStorage.getItem('tv.kadr.hq')") == "false", "prefs: economy frames stored")
            ok(tv, "hq")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            ok(tv, "about"); tv.wait_for_timeout(500)
            shot(tv, "04-about"); look_ok(tv, "about"); explore(tv, "about")
            check(tv.evaluate("() => { const i = document.querySelector('.tmdb-logo'); return i && i.complete && i.naturalWidth > 0; }"), "about: TMDB logo shown (bundled SVG)")
            check("This product uses the TMDB API but is not endorsed or certified by TMDB." in tv_text(tv), "about: TMDB notice, exact wording")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            ok(tv, "prefs"); tv.wait_for_timeout(200); ok(tv, "setup"); tv.wait_for_timeout(1200)
            check(L("Кадры:", "Frames:") in tv_text(tv) and L("фильм", "film") in tv.evaluate("() => document.querySelector('.setup-status').innerText"), "setup: shows the frames are there")
            shot(tv, "05-setup-ok"); look_ok(tv, "setup"); explore(tv, "setup")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(200); tv.keyboard.press("Escape"); tv.wait_for_timeout(300)

            print("== «Угадай фильм»")
            ok(tv, "mode-frame"); tv.wait_for_timeout(400)
            shot(tv, "06-lobby-solo"); look_ok(tv, "lobby"); explore(tv, "lobby")
            ok(tv, "opt-cats"); tv.wait_for_timeout(300)
            shot(tv, "07-cats"); look_ok(tv, "cats"); explore(tv, "cats")
            check(tv.evaluate("() => document.querySelectorAll('.cat-tile').length") == L(6, 5), "cats: %d categories in July (no New Year)" % L(6, 5))
            ok(tv, "cat-series"); tv.wait_for_timeout(150)
            check("series" in json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.prefs')"))[L("cats", "cats_en")], "cats: series switched on (stored per language)")
            ok(tv, "cat-series")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            start_from_lobby(tv, "mode-frame", 5)
            check(st(tv, "G.cfg.solo && G.seq.length === 5"), "solo game with 5 frames")
            lead = st(tv, "G.R.t0 - Date.now()")
            check(2000 < lead <= 3000, "the first picture holds still for 3 s (%d ms left)" % lead)
            tv.wait_for_timeout(300)
            check(st(tv, "L.step") == 0 and tv.evaluate("() => document.querySelector('.film-px').width") == 6, "pixel step 0: 6 columns")
            secrecy(tv, "frame q1")
            shot(tv, "08-frame-q-start"); look_ok(tv, "frame q")
            explore(tv, "frame q")
            if st(tv, "G.R.t0 - Date.now()") > 300:
                check(st(tv, "L.step") == 0 and tv.evaluate("() => document.querySelector('.side-clock').textContent.trim()") == "20",
                      "still the first step and the clock at 20 during the still picture")
            tv.wait_for_timeout(int(max(0, st(tv, "G.R.t0 - Date.now()"))) + 6300)
            w = tv.evaluate("() => document.querySelector('.film-px').width")
            check(w >= 16, "pixel reveal advanced to %d columns after 6 s" % w)
            z = tv.evaluate("() => document.querySelector('.film-zoom').style.transform")
            check(z.startswith("scale(1.") and z != "scale(1.320)", "zoom eases out step by step (%s)" % z)
            check(tv.evaluate("() => getComputedStyle(document.querySelector('.film-full')).opacity") == "0", "the sharp frame stays hidden under the pixels")
            shot(tv, "09-frame-q-pixels")
            el = st(tv, "Date.now() - G.R.t0")
            answer_digit(tv, True)
            sc = st(tv, "G.P.tv.score")
            check(sc >= 250 and sc <= 1000 and abs(sc - (1000 - 750 * el / 20000.0)) < 80, "speed points for a right answer (%d after %.1f s)" % (sc, el / 1000.0))
            check(L("Верно! +", "Correct! +") in tv_text(tv) and tv.evaluate("() => document.querySelectorAll('.opt-right').length") == 1, "reveal: right option green, «Верно!»")
            check(tv.evaluate("() => !!document.querySelector('.film-cap') && !document.querySelector('.film-px')"), "reveal: the sharp frame with the caption")
            check(focus_id(tv) == "next", "reveal: «Дальше» has the focus")
            shot(tv, "10-frame-reveal-right"); look_ok(tv, "reveal")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 1 && G.phase === 'q'")
            answer_digit(tv, False)
            check(st(tv, "G.P.tv.score") == sc and L("Мимо", "Wrong") in tv_text(tv), "wrong answer: no points, «Мимо»")
            check(tv.evaluate("() => document.querySelectorAll('.opt-wrong').length") == 1, "reveal: the wrong pick is red")
            shot(tv, "11-frame-reveal-wrong")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 2 && G.phase === 'q'")
            print("   (waiting 3 + 20 s for a time-out)")
            t_q = time.time()
            wait_for(tv, "G.phase === 'reveal'", 27)
            check(time.time() - t_q > 21.5, "time-out comes after the still picture + 20 s (%.1f s)" % (time.time() - t_q))
            check(L("Время вышло", "Time is up") in tv_text(tv) and st(tv, "G.P.tv.score") == sc, "time out: «Время вышло», no points")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 3 && G.phase === 'q'")
            tv.wait_for_timeout(1200)
            print("   (pause during the still picture)")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            lp = st(tv, "G.R.t0 - Date.now()")
            tv.wait_for_timeout(1500)
            check(st(tv, "L.step") == 0 and st(tv, "G.R.t0 - Date.now()") < lp - 1200, "paused in the still picture: still the first step")
            tv.keyboard.press("Enter"); tv.wait_for_timeout(200)
            lr = st(tv, "G.R.t0 - Date.now()")
            check(lr > 1000 and abs(lr - (lp - 200)) < 700, "after the pause the still picture goes on where it stopped (%d → %d ms)" % (lp, lr))
            tv.wait_for_timeout(int(max(0, lr)) + 1200)
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            check(tv.evaluate("() => TV.dialogOpen()") and L("Пауза", "Paused") in tv.evaluate("() => document.querySelector('.tv-dialog').innerText"), "Back: pause dialog")
            shot(tv, "12-pause")
            e1 = st(tv, "Date.now() - G.R.t0"); tv.wait_for_timeout(2000)
            c1 = tv.evaluate("() => document.querySelector('.side-clock').textContent")
            tv.wait_for_timeout(1500)
            check(tv.evaluate("() => document.querySelector('.side-clock').textContent") == c1, "the clock stands still under the pause")
            tv.keyboard.press("Enter"); tv.wait_for_timeout(300)
            check(not tv.evaluate("() => TV.dialogOpen()") and st(tv, "G.phase === 'q'"), "«Продолжить» resumes the question")
            el2 = st(tv, "Date.now() - G.R.t0")
            check(el2 < e1 + 1500, "paused time is not counted (%.1f s → %.1f s)" % (e1 / 1000.0, el2 / 1000.0))
            answer_digit(tv, True)
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 4 && G.phase === 'q'")
            answer_digit(tv, True)
            total = st(tv, "G.P.tv.score")
            check(L("Итоги", "Results") in tv_text(tv), "last frame: the button says «Итоги»")
            tv.keyboard.press("Enter"); tv.wait_for_timeout(600)
            check(screen(tv) == "result", "result screen")
            check(str(total) in tv_text(tv) and L("Угадано 3 из 5", "Guessed 3 of 5") in tv_text(tv), "result: score and 3 of 5")
            shot(tv, "13-result-solo"); look_ok(tv, "result"); explore(tv, "result")
            best = json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.best')"))
            check(best["frame"]["score"] == total, "record stored")
            check(tv.evaluate("() => localStorage.getItem('tv.kadr.game')") is None, "finished game is not offered for resume")
            ok(tv, "menu"); tv.wait_for_timeout(300)

            print("== records survive a reload")
            reload_keep(tv); wait_for(tv, "KADR.pack().frames > 100"); tv.wait_for_timeout(300)
            ok(tv, "prefs"); tv.wait_for_timeout(300)
            check(str(total) in tv_text(tv) and L("1\nигра", "1\ngame") in tv_text(tv), "prefs: record and games count after reload")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)

            print("== «По кусочкам» + reload in the middle")
            start_from_lobby(tv, "mode-tiles", 5)
            check(tv.evaluate("() => document.querySelectorAll('.film-tiles .tile').length") == 20, "tiles: 4 x 5 covers")
            secrecy(tv, "tiles q1")
            tv.wait_for_timeout(1200)
            check(tv.evaluate("() => document.querySelectorAll('.tile.is-off').length") == 0, "tiles: all closed during the still picture")
            tv.wait_for_timeout(int(max(0, st(tv, "G.R.t0 - Date.now()"))) + 3300)
            off = tv.evaluate("() => document.querySelectorAll('.tile.is-off').length")
            check(3 <= off <= 5, "tiles: one opens every second (%d after 3.3 s)" % off)
            shot(tv, "14-tiles-q"); look_ok(tv, "tiles")
            answer_digit(tv, True)
            s1 = st(tv, "G.P.tv.score")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 1 && G.phase === 'q'")
            seq = st(tv, "G.seq.join(',')")
            reload_keep(tv); wait_for(tv, "KADR.pack().frames > 100"); tv.wait_for_timeout(400)
            check(focus_id(tv) == "resume" and L("Продолжить игру", "Continue the game") in tv_text(tv), "after a reload: «Продолжить игру» focused on home")
            shot(tv, "15-home-resume"); look_ok(tv, "home resume"); explore(tv, "home resume")
            ok(tv, "resume"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.n") == 1 and st(tv, "G.P.tv.score") == s1 and st(tv, "G.seq.join(',')") == seq, "resumed at frame 2 with the score and the same films")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(250)
            dialog_pick(tv, L("Закончить игру", "End the game"))
            check(L("Закончить игру?", "End the game?") in tv.evaluate("() => document.querySelector('.tv-dialog').innerText"), "«Закончить игру» asks again")
            shot(tv, "15b-abandon-confirm")
            dialog_pick(tv, L("Закончить", "End"))
            check(screen(tv) == "home" and tv.evaluate("() => localStorage.getItem('tv.kadr.game')") is None, "abandoned: home, nothing to resume")

            print("== «Год выпуска»")
            ok(tv, "mode-year"); tv.wait_for_timeout(300)
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(focus_id(tv) == "ypick", "year picker focused")
            y = st(tv, "KADR.items().filter(i => i.id === G.R.id)[0].y")
            if y != 1990:
                check(str(y) not in tv.evaluate("() => document.querySelector('.tv-stage').innerText"), "the year is not on the TV before the answer")
            for k in ("ArrowRight", "ArrowRight", "ArrowUp", "ArrowLeft"):
                tv.keyboard.press(k)
            check(tv.evaluate("() => document.querySelector('.ypick-num').textContent") == "2001", "picker: ▶▶▲◀ → 2001")
            for d in "1975":
                tv.keyboard.press(d)
            check(tv.evaluate("() => document.querySelector('.ypick-num').textContent") == "1975", "picker: digits type a year")
            shot(tv, "16-year-q"); look_ok(tv, "year q"); explore(tv, "year q")
            tv.keyboard.press("Enter"); wait_for(tv, "G.phase === 'reveal'")
            exp = max(0, 800 - 80 * abs(1975 - y)) if y != 1975 else 1000
            check(st(tv, "G.P.tv.score") == exp, "year points: %d for 1975 vs %d" % (exp, y))
            check(tv.evaluate("() => document.querySelector('.year-big').textContent") == str(y), "reveal: the year, big")
            shot(tv, "17-year-reveal"); look_ok(tv, "year reveal")
            end_game(tv)

            print("== «По описанию»")
            ok(tv, "mode-plot"); tv.wait_for_timeout(300)
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(tv.evaluate("() => !!document.querySelector('.film-card-plot') && !document.querySelector('.film-full')"), "plot: an intertitle, no frame before the answer")
            secrecy(tv, "plot q1")
            shot(tv, "18-plot-q"); look_ok(tv, "plot q")
            answer_digit(tv, True)
            tv.wait_for_timeout(600)
            check(tv.evaluate("() => !!document.querySelector('.film-full') && document.querySelector('.film-full').naturalWidth > 0"), "plot reveal: the film's frame from the pack")
            shot(tv, "19-plot-reveal"); look_ok(tv, "plot reveal")
            end_game(tv)

            print("== daily game")
            ok(tv, "mode-daily"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.daily && G.cfg.mode === 'frame' && G.seq.length === 5"), "daily: 5 frames")
            day1 = st(tv, "G.seq.join(',')"); opts1 = st(tv, "G.R.opts.join(',')")
            for i in range(5):
                wait_for(tv, "G.n === %d && G.phase === 'q'" % i)
                answer_digit(tv, i % 2 == 0)
                tv.keyboard.press("Enter")
            tv.wait_for_timeout(600)
            check(screen(tv) == "result" and L("дней подряд", "days in a row") in tv_text(tv), "daily result with the streak")
            shot(tv, "20-daily-result")
            daily = json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.' + '%s')" % L('daily', 'daily_en') + ""))
            check(daily["right"] == 3 and daily["of"] == 5, "daily stored: 3 of 5")
            ok(tv, "again"); tv.wait_for_timeout(400)
            check(L("Сегодня: 3 из 5", "Today: 3 of 5") in tv_text(tv), "home: today's daily result on the tile")
            ok(tv, "mode-daily"); tv.wait_for_timeout(300)
            check(L("Сегодня уже сыграно", "Already played today") in tv.evaluate("() => document.querySelector('.tv-dialog').innerText"), "second daily the same day: dialog")
            shot(tv, "21-daily-again")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(200)
            # another TV, same day: same films and options; next day: other films
            ctx2, tv2 = tv_page(b, day="2026-07-01"); attach(tv2)
            tv2.goto(URL); wait_for(tv2, "KADR.pack().frames > 100")
            ok(tv2, "mode-daily"); wait_for(tv2, "G && G.phase === 'q'")
            check(st(tv2, "G.seq.join(',')") == day1 and st(tv2, "G.R.opts.join(',')") == opts1, "daily: same films and same option order on another TV")
            ctx2.close()
            ctx3, tv3 = tv_page(b, day="2026-07-02"); attach(tv3)
            tv3.goto(URL); wait_for(tv3, "KADR.pack().frames > 100")
            ok(tv3, "mode-daily"); wait_for(tv3, "G && G.phase === 'q'")
            check(st(tv3, "G.seq.join(',')") != day1, "daily: another day, other films")
            ctx3.close()

            print("== frames that do not load")
            errs_before = len(errors)
            tmdb_ctl(fail="*")
            ok(tv, "mode-frame"); tv.wait_for_timeout(300)
            ok(tv, "start")
            wait_for(tv, "G && G.phase === 'stuck'", 40)
            check(L("Плёнка не крутится", "The reel is stuck") in tv_text(tv) and focus_id(tv) == "toplot", "three films failed: «Плёнка не крутится», plot offered")
            shot(tv, "22-frames-fail"); look_ok(tv, "stuck")
            tmdb_ctl(reset=1)
            tv.keyboard.press("Enter"); wait_for(tv, "G && G.phase === 'q' && G.cfg.mode === 'plot'")
            check(True, "«Играть по описанию» starts a plot game")
            del errors[errs_before:]          # the 404s of the failing frames are expected here
            end_game(tv)
            check(screen(tv) == "home", "back home")
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
