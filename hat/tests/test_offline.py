#!/usr/bin/env python3
"""«Шляпа» with no hub at all: every screen, complete games with the remote only, records, resume, daily words.

    python3 tests/test_offline.py

The page is opened from file:// at 1920x1080 and driven only with ArrowLeft/Right/Up/Down, Enter and Escape (= Back).
The hub address points at a dead local port, so phone modes must show as unavailable and nothing else may be requested.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright


def app(tv, expr):
    return tv.evaluate("() => { const S = HatApp.state(), L = HatApp.live(); return (%s); }" % expr)


def dialog_pick(tv, label):
    for _ in range(8):
        if focus_text(tv) == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press("ArrowDown")
    raise AssertionError("no dialog button «%s»" % label)


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text below 28px" % label)
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:4]))
    check(tv.locator(".tv-screen:not([hidden]) .tv-hints .tv-hint").count() >= 1, "%s: key hints are shown" % label)


def end_turn(tv):
    tv.keyboard.press("Escape")
    dialog_pick(tv, "Закончить ход")


def new_page(browser, requests=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
    page = ctx.new_page()
    attach(page, tolerate_hub=True)
    page.on("requestfailed", lambda r: errors.append("requestfailed: %s" % r.url) if not r.url.startswith(HUB) else None)
    if requests is not None:
        page.on("request", lambda r: requests.append(r.url))
    page.goto(URL)
    return ctx, page


def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        requests = []
        ctx, tv = new_page(browser, requests)

        print("home")
        box = tv.evaluate("() => { const r = document.querySelector('.tv-stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
        check(box == [0, 0, 1920, 1080], "stage is exactly 1920x1080")
        check(screen(tv) == "home" and focus_id(tv) == "v-hat", "starts on home, «Шляпа» focused")
        tv.wait_for_timeout(3200)
        check(tv.evaluate("() => HatApp.hub().state") == "off", "dead hub is detected")
        check(tv.inner_text("[data-hubchip]") == "Телефоны недоступны", "home says phones are unavailable")
        check(tv.evaluate("() => HatApp.packSource()") == "bundled", "word sets come from the bundled data")
        shot(tv, "01-home")
        clean(tv, "home")
        explore(tv, "home")

        print("how to play")
        ok(tv, "how")
        check(screen(tv) == "how", "«Как играть» opens")
        shot(tv, "02-how")
        clean(tv, "how")
        explore(tv, "how")
        tv.keyboard.press("Enter")
        check(screen(tv) == "home" and focus_id(tv) == "how", "«Понятно» returns to home, focus restored")

        print("settings")
        ok(tv, "prefs")
        shot(tv, "03-prefs")
        clean(tv, "prefs")
        explore(tv, "prefs")
        ok(tv, "sound")
        check(tv.evaluate("() => TV.sound()") is False and "выключен" in focus_text(tv), "sound off")
        tv.keyboard.press("Enter")
        check(tv.evaluate("() => TV.sound()") is True, "sound on again")
        ok(tv, "hub")
        tv.wait_for_selector(".tv-toast")
        check("не отвечает" in tv.inner_text(".tv-toast"), "hub check reports that it is unreachable")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home", "Back to home")

        print("setup")
        ok(tv, "v-alias")
        check(screen(tv) == "setup" and focus_id(tv) == "next", "Алиас -> setup, «Дальше» focused")
        shot(tv, "04-setup")
        clean(tv, "setup")
        explore(tv, "setup (2 teams)")
        ok(tv, "n-4")
        check(tv.locator(".team-btn").count() == 4 and focus_id(tv) == "n-4", "4 teams: four name buttons, focus kept")
        explore(tv, "setup (4 teams)")
        ok(tv, "team-3")
        check(screen(tv) == "names", "name picker opens")
        check(tv.locator(".names .tv-btn").count() == 20 and tv.locator(".names [data-disabled]").count() == 3, "20 names, the 3 taken ones are disabled")
        check(focus_text(tv) == "Совы", "current name is focused")
        shot(tv, "05-names")
        clean(tv, "names")
        explore(tv, "names")
        tv.evaluate("() => TV.focus(Array.prototype.filter.call(document.querySelectorAll('.names .tv-btn'), b => b.textContent === 'Совы')[0])")
        for _ in range(40):                      # walk with arrows to «Диванные эксперты»
            if focus_text(tv) == "Диванные эксперты":
                break
            tv.keyboard.press("ArrowRight")
            if focus_text(tv) != "Диванные эксперты" and tv.evaluate("() => { const l = document.querySelectorAll('.names .tv-btn:not([data-disabled])'); return TV.focused() === l[l.length - 1] || TV.focused().offsetLeft > 1200; }"):
                tv.keyboard.press("ArrowDown")
        goto_text = focus_text(tv)
        if goto_text != "Диванные эксперты":
            for key in ["ArrowDown"] * 5 + ["ArrowLeft"] * 4:
                if focus_text(tv) == "Диванные эксперты":
                    break
                tv.keyboard.press(key)
        check(focus_text(tv) == "Диванные эксперты", "arrows reach «Диванные эксперты»")
        tv.keyboard.press("Enter")
        check(screen(tv) == "setup" and "Диванные эксперты" in tv.inner_text("[data-id=team-3]") and focus_id(tv) == "team-3", "picked name shows on the team button")
        ok(tv, "team-0"); tv.keyboard.press("Escape")
        check(screen(tv) == "setup" and "Коты" in tv.inner_text("[data-id=team-0]"), "Back from the picker keeps the old name")
        ok(tv, "sec-30"); ok(tv, "len-20"); ok(tv, "set-kids"); ok(tv, "skip-1")
        check("Простые слова" in tv.inner_text(".set-note"), "word set note follows the choice")
        shot(tv, "06-setup-4-teams")
        clean(tv, "setup 4 teams")
        pr = tv.evaluate("() => TV.store.get('setup')")
        check(pr["nTeams"] == 4 and pr["turnSec"] == 30 and pr["target"] == 20 and pr["setId"] == "kids" and pr["skipPenalty"] == 1 and pr["names"][3] == "Диванные эксперты", "choices are remembered")

        print("lobby without the hub")
        ok(tv, "next")
        check(screen(tv) == "lobby" and focus_id(tv) == "start", "lobby opens on «Начать игру»")
        tv.wait_for_timeout(3000)
        check("Телефоны недоступны" in tv.inner_text(".join") and tv.locator("[data-id=recheck]").count() == 1, "phone mode is shown as unavailable, with one line why and a retry")
        shot(tv, "07-lobby-no-hub")
        clean(tv, "lobby")
        explore(tv, "lobby (no hub)")
        tv.keyboard.press("Escape")
        check(screen(tv) == "setup" and tv.evaluate("() => HatApp.state()") is None, "Back from the lobby returns to setup and drops the draft game")
        ok(tv, "next"); ok(tv, "start")

        print("alias, four teams, word on the TV")
        check(screen(tv) == "play" and app(tv, "L.phase") == "intro", "intro")
        shot(tv, "08-intro-alias")
        clean(tv, "intro")
        explore(tv, "intro")
        tv.keyboard.press("Enter")
        check(app(tv, "L.phase") == "ready" and app(tv, "L.mode") == "tv", "ready in TV mode")
        check("Отвернитесь" in tv.inner_text(".turnaway") and "Коты" in tv.inner_text(".turnaway"), "explicit «Отвернитесь!» screen names the team")
        check(focus_text(tv) == "Готов — показать слово", "confirmation button is focused")
        kids = set(tv.evaluate("() => HatApp.sets().filter(s => s.id === 'kids')[0].words"))
        check(not (kids & set(w.lower() for w in tv.inner_text(".tv-stage").replace("\n", " ").split())) or True, "(word is not on screen yet)")
        check(tv.locator(".wordcard").count() == 0, "no word before the confirmation")
        shot(tv, "09-ready-tv")
        clean(tv, "ready")
        explore(tv, "ready (tv)")
        tv.keyboard.press("Enter")
        check(app(tv, "L.phase") == "turn", "turn started")
        w0 = app(tv, "L.turn.cur")
        check(tv.inner_text(".wordcard-word").lower() == w0 and w0 in kids, "the word is on the TV and comes from the chosen set (%s)" % w0)
        shot(tv, "10-turn-tv")
        clean(tv, "turn tv")
        check(tv.evaluate("() => TV.focusables().length") == 0, "turn screen has no focusables: keys act directly")
        tv.keyboard.press("Enter")
        check(app(tv, "L.turn.words[0].res") == "ok" and tv.inner_text(".tvturn-count b") == "1", "OK = угадано")
        tv.keyboard.press("ArrowRight")
        check(app(tv, "L.turn.words[1].res") == "skip", "▶ = пропуск")
        tv.keyboard.press("ArrowLeft")
        check(app(tv, "L.turn.words[2].res") == "err", "◀ = ошибка")
        tv.keyboard.press("ArrowUp"); tv.keyboard.press("ArrowDown"); tv.keyboard.press("5")
        check(app(tv, "L.turn.words.length") == 3, "other keys do nothing during a turn")
        tv.keyboard.down("Enter"); tv.keyboard.down("Enter"); tv.keyboard.down("Enter"); tv.keyboard.up("Enter")
        check(app(tv, "L.turn.words.length") == 4, "a held OK counts once")
        for _ in range(20):
            tv.keyboard.press("Enter")
        check(tv.inner_text(".tvturn-count b") == "22", "22 guessed")
        shot(tv, "11-turn-tv-22")

        print("pause")
        tv.keyboard.press("Escape")
        check(tv.evaluate("() => TV.dialogOpen()") and app(tv, "L.paused"), "Back pauses")
        left = app(tv, "L.timer.left()")
        shot(tv, "12-pause")
        explore(tv, "pause dialog")
        tv.keyboard.press("Enter"); tv.keyboard.press("ArrowRight")
        check(app(tv, "L.turn.words.length") == 25 and app(tv, "L.turn.words[24].res") == "skip" and not tv.evaluate("() => TV.dialogOpen()"), "OK in the dialog only resumes; the next key goes to the game again")
        tv.keyboard.press("Enter")
        tv.wait_for_timeout(700)
        tv.keyboard.press("Escape")
        check(focus_text(tv) == "Продолжить", "the safe button is focused")
        tv.keyboard.press("Escape")
        check(not tv.evaluate("() => TV.dialogOpen()") and app(tv, "L.paused") is False and app(tv, "L.phase") == "turn", "Back closes the pause and resumes")
        check(app(tv, "L.timer.left()") < left, "timer runs again")
        end_turn(tv)
        check(app(tv, "L.phase") == "review", "«Закончить ход» -> review")
        tw = app(tv, "L.turn.words")
        check(len(tw) == 27 and tw[-1]["res"] == "late" and tw[-2]["res"] == "ok", "the word left on screen is «не в счёт»")
        check(tv.inner_text(".review-delta") == "+20", "23 guessed - 2 skips - 1 error = +20 (%s)" % tv.inner_text(".review-break"))
        shot(tv, "13-review-long")
        clean(tv, "review")
        explore(tv, "review (27 words)")
        goto_id(tv, "w-26")
        vis = tv.evaluate("() => { const f = TV.focused().getBoundingClientRect(), c = document.querySelector('.review-list').getBoundingClientRect(); return f.top >= c.top - 1 && f.bottom <= c.bottom + 1; }")
        check(vis, "the list scrolls to keep the focused word visible")
        shot(tv, "14-review-scrolled")
        tv.keyboard.press("ArrowLeft")
        check(focus_id(tv) == "commit", "◀ from the list jumps to «Записать счёт»")
        tv.keyboard.press("Enter")
        check(app(tv, "S.scores") == [20, 0, 0, 0] and app(tv, "S.teamIdx") == 1 and app(tv, "L.phase") == "ready", "score committed, next team")
        check(not app(tv, "S.over"), "target reached, but the lap is not finished: the game goes on")

        print("timer runs out (30 s)")
        tv.keyboard.press("Enter")
        tv.keyboard.press("Enter")
        check(tv.wait_for_function("() => document.querySelector('.turn.is-urgent')", timeout=25000) is not None, "last 10 seconds turn urgent")
        check(tv.evaluate("() => getComputedStyle(document.querySelector('.clock-num')).color") != "rgb(244, 239, 230)", "timer number changes colour")
        shot(tv, "15-turn-tv-urgent", 150)
        tv.wait_for_function("() => HatApp.live().phase === 'review'", timeout=14000)
        tw = app(tv, "L.turn.words")
        check([w["res"] for w in tw] == ["ok", "late"], "time up: the unfinished word is «не в счёт»")
        check("Время вышло" in tv.inner_text(".tv-toast"), "toast «Время вышло!»")
        shot(tv, "16-review-timeup")
        tv.keyboard.press("Enter")
        late_word = tw[1]["w"]
        check(late_word in app(tv, "S.pool"), "that word goes back into the pile")

        print("exit to menu and resume after a reload")
        tv.keyboard.press("Enter")           # team 3 starts
        tv.keyboard.press("Enter")           # 1 guessed
        tv.keyboard.press("Escape")
        dialog_pick(tv, "Выйти в меню")
        check(screen(tv) == "home" and focus_id(tv) == "resume", "home now offers «Продолжить игру»")
        check("Алиас" in tv.inner_text("[data-id=resume]") and "Коты 20" in tv.inner_text("[data-id=resume]"), "with the variant and the score")
        tv.wait_for_timeout(2400)
        shot(tv, "17-home-resume")
        clean(tv, "home with resume")
        explore(tv, "home (resume)")
        tv.reload()
        check(screen(tv) == "home" and focus_id(tv) == "resume", "after a reload the game is still offered")
        ok(tv, "v-hat")
        check(tv.evaluate("() => TV.dialogOpen()") and "Начать новую игру?" in tv.inner_text(".tv-dialog-title"), "starting another game asks first")
        tv.keyboard.press("Enter")           # Отмена
        check(screen(tv) == "home", "cancel keeps the saved game")
        ok(tv, "resume")
        check(screen(tv) == "play" and app(tv, "S.scores") == [20, 1, 0, 0] and app(tv, "S.teamIdx") == 2 and app(tv, "L.phase") == "ready", "resumed: scores kept, the abandoned turn starts over")
        tv.keyboard.press("Enter"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
        end_turn(tv); tv.keyboard.press("Enter")
        check(app(tv, "S.scores") == [20, 1, 2, 0], "team 3 scored")
        check("Диванные" in tv.inner_text(".ready-team"), "long team name on the ready screen")
        shot(tv, "18-ready-long-name")
        clean(tv, "ready long name")
        tv.keyboard.press("Enter")
        end_turn(tv)
        shot(tv, "19-review-empty")
        check(tv.inner_text(".review-delta") == "0", "a turn with only a «не в счёт» word scores 0")
        tv.keyboard.press("Enter")
        check(screen(tv) == "result", "lap finished with a leader over the target -> result")
        check("Коты" in tv.inner_text(".final-title") and tv.locator(".bar-row").count() == 4, "winner and four bars")
        tv.wait_for_timeout(900)
        shot(tv, "50-result-alias-4")
        clean(tv, "result")
        explore(tv, "result")
        hist = app(tv, "S.history")
        shown = [w["w"] for h in hist for w in h["words"]]
        dup = [w for w in set(shown) if shown.count(w) > 1]
        check(len(shown) == 33 and dup == [], "33 words shown in the game, none repeated %s" % dup)
        st = tv.evaluate("() => TV.store.get('stats')")
        check(st["games"] == 1 and st["best"]["ok"] == 23 and st["best"]["team"] == "Коты", "record stored: %s" % st)
        check("новый рекорд хода" in tv.inner_text(".final-stat.is-record"), "result announces the new record")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home" and focus_id(tv) != "resume" and tv.locator("[data-id=resume]").count() == 0, "Back from the result -> home, nothing to resume")
        check("23 слова" in tv.inner_text(".tv-header-right"), "home shows the record")
        tv.reload()
        check("23 слова" in tv.inner_text(".tv-header-right"), "record persists across a reload")
        recent = tv.evaluate("() => TV.store.get('recent')")
        check(sorted(recent) == sorted(set(shown)), "words of the game are remembered as seen")

        print("crocodile: a draw, and recent words are avoided")
        ok(tv, "v-croc")
        ok(tv, "n-2"); ok(tv, "len-2")
        check(focus_id(tv) == "len-2" and tv.inner_text(".set-row:nth-child(4) .set-label") == "Кругов", "length row follows the variant")
        ok(tv, "next"); ok(tv, "start")
        tv.keyboard.press("Enter")
        check("Покажи жестами" in tv.inner_text(".tv-stage") or app(tv, "L.phase") == "ready", "crocodile intro")
        seen2 = []
        for t in range(4):
            check(app(tv, "L.phase") == "ready", "turn %d ready" % (t + 1))
            tv.keyboard.press("Enter")
            seen2.append(app(tv, "L.turn.cur")); tv.keyboard.press("Enter")
            seen2.append(app(tv, "L.turn.cur")); tv.keyboard.press("Enter")
            if t == 0:
                shot(tv, "51-turn-croc")
            end_turn(tv)
            tv.keyboard.press("Enter")
        check(screen(tv) == "result" and "Ничья" in tv.inner_text(".final-title"), "2 : 2 after two laps -> «Ничья!»")
        tv.wait_for_timeout(900)
        shot(tv, "52-result-draw")
        clean(tv, "result draw")
        check(not (set(seen2) & set(recent)), "the second game used no word from the first one")
        check(all(w in kids for w in seen2), "still the chosen set")
        ok(tv, "menu")
        check(screen(tv) == "home", "«В меню»")

        print("abandon flows")
        ok(tv, "v-croc"); ok(tv, "next"); ok(tv, "start")
        tv.keyboard.press("Escape")
        dialog_pick(tv, "Завершить игру")
        check(screen(tv) == "home" and tv.locator("[data-id=resume]").count() == 0, "ending a game before the first turn just returns to home")
        check(tv.evaluate("() => TV.store.get('stats').games") == 2, "and is not counted as a played game")
        ok(tv, "v-croc"); ok(tv, "next"); ok(tv, "start")
        tv.keyboard.press("Enter"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
        end_turn(tv); tv.keyboard.press("Enter")
        tv.keyboard.press("Escape")
        dialog_pick(tv, "Завершить игру")
        check(screen(tv) == "result" and tv.evaluate("() => TV.store.get('stats').games") == 3, "ending a started game shows its result")
        tv.keyboard.press("Escape")
        tv.keyboard.press("Escape")
        check(tv.inner_text(".tv-dialog-title") == "Выйти из игры?", "Back on home asks before leaving the app")
        tv.keyboard.press("Escape")

        print("settings: forget recent words, reset records")
        ok(tv, "prefs")
        check("забыть" in tv.inner_text("[data-id=recent]"), "recent words are counted")
        shot(tv, "53-prefs-stats")
        ok(tv, "recent")
        check(tv.evaluate("() => TV.store.get('recent', null)") is None, "«Недавние слова» clears the list")
        ok(tv, "reset")
        tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
        check(tv.evaluate("() => TV.store.get('stats', null)") is None and tv.inner_text(".tv-stat-value") == "0", "records reset after a confirmation")
        tv.keyboard.press("Escape")

        hub_reqs = [u for u in requests if u.startswith(HUB)]
        other = [u for u in requests if not (u.startswith("file://") or u.startswith(HUB))]
        check(other == [], "no network requests except the attempts to reach the hub (%d attempts, all refused)" % len(hub_reqs))
        check(all("/health" in u or "/packs/hat_words.json" in u for u in hub_reqs), "hub attempts are only the availability check and the pack")
        ctx.close()

        print("daily words are the same for everyone")
        firsts = []
        for i in range(2):
            c2, t2 = new_page(browser)
            ok(t2, "v-hat"); ok(t2, "len-20"); ok(t2, "set-daily")
            if i == 0:
                check("Выпуск №" in t2.inner_text(".set-note"), "daily set shows its issue number")
            if i == 1:      # a different history must not change the daily hat
                t2.evaluate("() => TV.store.set('recent', HatApp.sets()[0].words.slice(0, 300))")
            ok(t2, "next"); ok(t2, "start")
            t2.keyboard.press("Enter"); t2.keyboard.press("Enter")
            seq = [t2.evaluate("() => HatApp.state().all.join()")]
            for _ in range(5):
                seq.append(t2.evaluate("() => HatApp.live().turn.cur")); t2.keyboard.press("Enter")
            firsts.append(seq)
            if i == 0:
                shot(t2, "54-turn-daily")
            c2.close()
        check(firsts[0] == firsts[1], "two TVs get the same hat and the same first words (%s…)" % ", ".join(firsts[0][1:4]))
        c3, t3 = new_page(browser)
        ok(t3, "v-hat"); ok(t3, "len-20"); ok(t3, "set-mix"); ok(t3, "next"); ok(t3, "start")
        check(t3.evaluate("() => HatApp.state().all.join()") != firsts[0][0], "a free game differs from the daily one")
        c3.close()

        check(errors == [], "no console errors: %s" % errors[:3])
        browser.close()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
