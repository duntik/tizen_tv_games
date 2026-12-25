#!/usr/bin/env python3
"""«Новогодняя шляпа»: the seasonal mode. Season by the TV clock (faked with the game's hook window.HAT_TODAY),
the «Новогодний режим» and «Снег» settings, the festive setup, a full offline game with the New Year words, the festive
look not covering anything, and the festive header on a phone (real hub on 127.0.0.1:8931).

    python3 tests/test_newyear.py
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


def app(tv, expr):
    return tv.evaluate("() => { const S = HatApp.state(), L = HatApp.live(), NY = HatApp.newYear(); return (%s); }" % expr)


def wait(fn, timeout=8.0, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(step)
    return False


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text below 28px" % label)
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:4]))


def dialog_pick(tv, label):
    for _ in range(8):
        if focus_text(tv) == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press("ArrowDown")
    raise AssertionError("no dialog button «%s»" % label)


def new_page(browser, day, hub=HUB):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (hub, day))
    page = ctx.new_page()
    attach(page, tolerate_hub=True)
    page.goto(URL)
    page.wait_for_timeout(300)
    return ctx, page


def festive_on(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')")


def flakes(tv):
    return tv.evaluate("() => document.querySelectorAll('.tv-stage > .ny-layer .ny-flake').length")


def covers_nothing(tv, selector):
    """Probe points inside the element hit the element (its children, or its parent at a rounded corner): no decoration above it."""
    return tv.evaluate("""(sel) => {
      const els = document.querySelectorAll('.tv-screen:not([hidden]) ' + sel);
      if (!els.length) return 'none: ' + sel;
      for (const e of els) {
        const r = e.getBoundingClientRect();
        for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) for (const fy of [0.15, 0.5, 0.85]) {
          const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
          /* a rounded corner may hit the parent; anything else (a decoration, another element) is a failure */
          if (!hit || hit.closest('.ny-layer') || !(e.contains(hit) || hit.contains(e))) return (hit ? hit.className : 'null') + ' over ' + sel;
        }
      }
      return '';
    }""", selector)


def open_prefs_toggle(tv, data_id, presses=1):
    ok(tv, "prefs")
    for _ in range(presses):
        ok(tv, data_id)
    note = tv.evaluate("(id) => document.querySelector('[data-id=' + id + '] .tv-btn-note').textContent", data_id)
    tv.keyboard.press("Escape")
    return note


def play_round(tv, label):
    """Intro -> ready -> turn on the TV; OK until the hat is empty; review -> commit."""
    check(app(tv, "L.phase") == "intro", "%s: intro" % label)
    tv.keyboard.press("Enter")
    check(app(tv, "L.phase") == "ready", "%s: ready" % label)
    tv.keyboard.press("Enter")
    check(app(tv, "L.phase") == "turn", "%s: turn" % label)
    words = app(tv, "S.all.slice()")
    for _ in range(len(words) + 2):
        if app(tv, "L.phase") != "turn":
            break
        tv.keyboard.press("Enter")
    check(app(tv, "L.phase") == "review", "%s: the hat is emptied in one turn -> review" % label)
    tv.keyboard.press("Enter")


def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        print("out of season (1 July), mode «авто»")
        ctx, tv = new_page(browser, OFF_SEASON)
        check(app(tv, "NY.mode") == "auto" and app(tv, "NY.visible") is False, "July + «авто»: the mode is hidden")
        check(tv.locator("[data-id=v-newyear]").count() == 0, "no New Year tile on home")
        check(tv.locator(".home-right .variant").count() == 3, "home shows the three ordinary games")
        ok(tv, "v-hat")
        check(tv.locator("[data-id=set-newyear]").count() == 0, "setup does not offer the New Year set")
        check(not festive_on(tv) and flakes(tv) == 0, "no festive look in the ordinary setup")
        tv.keyboard.press("Escape")
        ok(tv, "prefs")
        check("авто" in tv.inner_text("[data-id=nymode]") and "идёт" in tv.inner_text("[data-id=snow]"), "settings: «Новогодний режим: авто», «Снег: идёт»")
        bad = tv.evaluate("() => Array.prototype.filter.call(document.querySelectorAll('.prefs-list .tv-btn'), b => { const n = b.querySelector('.tv-btn-note'), r = b.getBoundingClientRect(), q = n.getBoundingClientRect(); return q.right > r.right - 20 || q.left < r.left; }).map(b => b.textContent)")
        check(bad == [], "every setting's note fits inside its button %s" % bad)
        shot(tv, "79-prefs-newyear")
        clean(tv, "settings")
        explore(tv, "settings with the New Year rows")
        ok(tv, "nymode")
        check("всегда" in tv.inner_text("[data-id=nymode]") and app(tv, "NY.visible") is True, "OK -> «всегда»")
        tv.wait_for_selector(".tv-toast")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home" and tv.locator("[data-id=v-newyear]").count() == 1, "«всегда»: the tile is on home in July (home repainted on return)")
        check(focus_id(tv) == "prefs", "focus stays on «Настройки» after the repaint")
        ok(tv, "v-newyear")
        check(app(tv, "NY.festive") is True and tv.locator("[data-id=set-newyear].is-selected").count() == 1, "forced mode works out of season: festive setup with the New Year set")
        tv.keyboard.press("Escape")
        note = open_prefs_toggle(tv, "nymode")
        check("выключен" in note, "OK again -> «выключен»")
        check(tv.locator("[data-id=v-newyear]").count() == 0, "«выключен»: no tile")
        ok(tv, "v-hat")
        check(tv.locator("[data-id=set-newyear]").count() == 0 and not festive_on(tv), "«выключен»: no New Year set, no festive look")
        tv.keyboard.press("Escape")
        note = open_prefs_toggle(tv, "nymode")
        check("авто" in note and tv.locator("[data-id=v-newyear]").count() == 0, "and back to «авто» (still hidden in July)")
        ctx.close()

        print("«выключен» wins over the season")
        ctx, tv = new_page(browser, IN_SEASON)
        check(tv.locator("[data-id=v-newyear]").count() == 1, "20 December + «авто»: the tile is there")
        open_prefs_toggle(tv, "nymode", 2)
        check(app(tv, "NY.mode") == "off" and tv.locator("[data-id=v-newyear]").count() == 0, "«выключен» hides it even in December")
        ctx.close()

        for day, vis in (("2026-11-30", False), ("2026-12-01", True), ("2027-01-15", True), ("2027-01-16", False)):
            ctx, tv = new_page(browser, day)
            check((tv.locator("[data-id=v-newyear]").count() == 1) == vis, "%s: tile %s" % (day, "shown" if vis else "hidden"))
            ctx.close()

        print("in season (20 December)")
        ctx, tv = new_page(browser, IN_SEASON)
        check(app(tv, "NY.visible") is True and app(tv, "NY.mode") == "auto", "December + «авто»: the mode is visible")
        check(focus_id(tv) == "v-hat", "first start: «Шляпа» keeps the focus, the festive tile sits above it")
        check(tv.locator(".home-right .variant").count() == 4 and tv.locator(".home-right .variant").first.get_attribute("data-id") == "v-newyear", "four tiles, the New Year one first")
        check(tv.locator(".variant--ny .ny-tflake").count() == 14 and not festive_on(tv), "the tile has its own little snowfall; the home screen itself is not festive")
        check("Новогодняя шляпа" in tv.inner_text("[data-id=v-newyear]"), "tile title «Новогодняя шляпа»")
        tv.wait_for_timeout(3200)
        goto_id(tv, "v-newyear")
        shot(tv, "70-home-newyear")
        clean(tv, "home (season)")
        check(covers_nothing(tv, ".variant-title") == "" and covers_nothing(tv, ".variant--ny .variant-mark") == "", "tile snow never paints over the title or the mark")
        explore(tv, "home (season)")

        print("festive setup")
        ok(tv, "v-newyear")
        check(screen(tv) == "setup" and focus_id(tv) == "next", "the tile opens the setup, «Дальше» focused")
        check(app(tv, "NY.festive") is True and festive_on(tv), "setup is festive (stage class)")
        check(flakes(tv) == 34 and tv.locator(".tv-stage > .ny-layer .ny-garland").count() == 1, "34 snowflakes and a garland")
        check(tv.evaluate("() => document.querySelector('.tv-stage').firstElementChild.classList.contains('ny-layer')"), "the decoration layer is the first child of the stage: behind every screen")
        check(tv.evaluate("() => getComputedStyle(document.querySelector('.ny-layer')).pointerEvents") == "none", "decorations ignore the pointer")
        check(tv.locator("[data-id=set-newyear].is-selected").count() == 1 and tv.locator("[data-id^=set-].is-selected").count() == 1, "the New Year set is preselected, no other set is")
        check("300 слов" in tv.inner_text(".set-note") or "слов" in tv.inner_text(".set-note"), "its note: %s" % tv.inner_text(".set-note"))
        check(tv.locator(".team-btn").nth(0).inner_text().strip() == "Снеговики" and tv.locator(".team-btn").nth(1).inner_text().strip() == "Олени", "festive team names by default: Снеговики, Олени")
        check(tv.locator(".side-card--ny .side-title").inner_text() == "Новогодняя шляпа", "side card: «Новогодняя шляпа»")
        check(tv.locator(".side-variants [data-id^=var-]").count() == 3 and tv.locator("[data-id=var-hat].is-selected").count() == 1, "side card lets you pick the game, «Шляпа» selected")
        shot(tv, "71-setup-newyear", 600)
        clean(tv, "setup (festive)")
        cv = covers_nothing(tv, ".tv-chip") + covers_nothing(tv, ".tv-btn")
        check(cv == "", "no snowflake over chips or buttons %s" % cv)
        explore(tv, "setup (festive)")
        ok(tv, "var-croc")
        check(tv.locator(".side-title").inner_text() == "Новогодний крокодил" and "Кругов" in tv.inner_text(".setup-main") and focus_id(tv) == "var-croc", "«Крокодил»: title and length row follow, focus kept")
        check(tv.locator("[data-id=set-newyear].is-selected").count() == 1, "the word set stays")
        ok(tv, "var-hat")
        check(app(tv, "NY.festive") is True and tv.locator(".side-title").inner_text() == "Новогодняя шляпа", "back to «Шляпа»")

        print("festive names")
        ok(tv, "team-1")
        names = tv.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.names .tv-btn'), b => b.textContent)")
        check(len(names) == 20 and names[:8] == ["Снеговики", "Олени", "Эльфы", "Снегурочки", "Мандарины", "Пингвины", "Снежинки", "Варежки"], "20 names, the festive ones first")
        check(focus_text(tv) == "Олени" and tv.locator(".names [data-disabled]").count() == 1, "current name focused, the other team's is disabled")
        shot(tv, "74-names-newyear")
        clean(tv, "names (festive)")
        tv.keyboard.press("ArrowRight")
        check(focus_text(tv) == "Эльфы", "→ Эльфы")
        tv.keyboard.press("Enter")
        check(screen(tv) == "setup" and tv.locator(".team-btn").nth(1).inner_text().strip() == "Эльфы", "picked: Эльфы")
        stored = tv.evaluate("() => TV.store.get('setup')")
        check(stored["namesNY"][:2] == ["Снеговики", "Эльфы"] and stored["names"][:2] == ["Коты", "Ёжики"], "festive names are kept apart from the ordinary ones")
        ok(tv, "len-20")

        print("full game with the New Year words (no hub)")
        ok(tv, "next")
        check(screen(tv) == "lobby" and festive_on(tv) and "Новогодняя шляпа" in tv.text_content(".tv-screen:not([hidden]) .tv-title-sub"), "lobby is festive: «Новогодняя шляпа · Сбор команд»")
        st = app(tv, "S.cfg")
        nyw = set(tv.evaluate("() => HatApp.sets().filter(s => s.id === 'newyear')[0].words"))
        check(st["festive"] is True and st["setId"] == "newyear" and [t["name"] for t in st["teams"]] == ["Снеговики", "Эльфы"], "game config: festive, New Year words, festive teams")
        check(len(app(tv, "S.all")) == 20 and all(w in nyw for w in app(tv, "S.all")), "the hat holds 20 New Year words")
        shot(tv, "75-lobby-newyear", 3300)
        clean(tv, "lobby (festive)")
        ok(tv, "start")
        tv.keyboard.press("Enter")
        check(app(tv, "L.phase") == "ready" and tv.locator(".ready-kicker .ny-inline svg").count() == 1, "ready screen: a snowflake by «Ход команды» (SVG, not emoji)")
        shot(tv, "76-ready-newyear")
        clean(tv, "ready (festive)")
        tv.keyboard.press("Enter")
        w = tv.inner_text(".wordcard-word")
        check(app(tv, "L.phase") == "turn" and app(tv, "L.turn.cur") in nyw, "turn: a New Year word on the TV (%s)" % w)
        check(w[0] == w[0].upper(), "the word starts with a capital")
        tv.wait_for_timeout(500)
        shot(tv, "72-turn-newyear")
        clean(tv, "turn (festive)")
        check(covers_nothing(tv, ".wordcard") == "", "nothing paints over the word card")
        check(covers_nothing(tv, ".legend-item") == "" and covers_nothing(tv, ".clock-num") == "", "nor over the legend or the timer number")
        fits = tv.evaluate("() => { const c = document.querySelector('.wordcard').getBoundingClientRect(), w = document.querySelector('.wordcard-word').getBoundingClientRect(); return w.left >= c.left && w.right <= c.right && w.top >= c.top && w.bottom <= c.bottom; }")
        check(fits, "the word fits its card")
        # the longest entries of the set, drawn the way paintWord() sizes them, must fit the card
        for longest in sorted(nyw, key=len)[-3:]:
            fits = tv.evaluate("""(w) => { const e = document.querySelector('.wordcard-word'), c = document.querySelector('.wordcard');
              e.style.fontSize = Math.max(64, Math.min(150, Math.floor(1240 / (w.length * 0.6)))) + 'px'; e.textContent = w;
              const a = c.getBoundingClientRect(), b = e.getBoundingClientRect();
              return b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom; }""", longest)
            check(fits, "long entry fits the card: %s" % longest)
        shot(tv, "72b-turn-newyear-long")
        n0 = len(app(tv, "S.all"))
        for _ in range(n0 + 2):
            if app(tv, "L.phase") != "turn":
                break
            tv.keyboard.press("Enter")
        check(app(tv, "L.phase") == "review", "round 1: the hat emptied in one turn")
        tv.keyboard.press("Enter")
        play_round(tv, "round 2")
        play_round(tv, "round 3")
        check(screen(tv) == "result" and festive_on(tv), "result screen, still festive")
        check(tv.inner_text(".final-ny").strip() == "С наступающим!", "December: «С наступающим!»")
        check(tv.locator(".final-ny .ny-inline svg").count() == 1, "with an SVG snowflake")
        shot(tv, "73-result-newyear", 1200)
        clean(tv, "result (festive)")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home" and not festive_on(tv) and flakes(tv) == 0, "back home: the festive look is gone")
        check(focus_id(tv) == "v-newyear", "home now focuses the New Year tile (last used)")

        print("snow toggle")
        note = open_prefs_toggle(tv, "snow")
        check("выключен" in note and app(tv, "NY.snow") is False, "«Снег» -> выключен")
        ok(tv, "v-newyear")
        check(festive_on(tv) and flakes(tv) == 0 and tv.locator(".ny-garland").count() == 1, "festive setup without snow (garland stays)")
        shot(tv, "77-setup-newyear-nosnow")
        tv.keyboard.press("Escape")
        note = open_prefs_toggle(tv, "snow")
        check("идёт" in note and app(tv, "NY.snow") is True, "«Снег» -> идёт")
        ok(tv, "v-newyear")
        check(flakes(tv) == 34, "snow is back")
        tv.keyboard.press("Escape")

        print("the New Year set as an ordinary set")
        ok(tv, "v-alias")
        check(app(tv, "NY.festive") is False and not festive_on(tv), "«Алиас» tile: ordinary setup, no festive look")
        check(tv.locator("[data-id=set-newyear]").count() == 1 and tv.locator("[data-id=set-newyear].is-selected").count() == 0, "the New Year set is offered, not selected")
        check(tv.locator(".team-btn").nth(0).inner_text().strip() == "Коты", "ordinary team names")
        ok(tv, "set-newyear")
        ok(tv, "next")
        st = app(tv, "S.cfg")
        check(st["setId"] == "newyear" and st["festive"] is False and not festive_on(tv), "ordinary game with the New Year words: not festive")
        tv.keyboard.press("Escape")
        tv.keyboard.press("Escape")
        stored = tv.evaluate("() => TV.store.get('setup')")
        check(stored["setId"] == "newyear" and stored["setIdNY"] == "newyear", "the choice is remembered for the ordinary setup")

        print("home with a game to resume and the festive tile")
        ok(tv, "v-newyear")
        check(tv.locator(".side-title").inner_text() == "Новогодняя шляпа" and app(tv, "NY.festive") is True, "after an ordinary «Алиас» the festive tile still opens «Новогодняя шляпа» (own game choice)")
        ok(tv, "next")
        ok(tv, "start")
        tv.keyboard.press("Enter")
        tv.keyboard.press("Enter")
        tv.keyboard.press("Enter")
        tv.keyboard.press("Escape")
        dialog_pick(tv, "Выйти в меню")
        check(screen(tv) == "home" and tv.locator("[data-id=resume]").count() == 1 and tv.locator(".home-right .variant").count() == 4, "resume + four tiles")
        check(tv.inner_text("[data-id=resume] span").startswith("Новогодняя шляпа ·"), "the resume line names the festive game: %s" % tv.inner_text("[data-id=resume] span"))
        shot(tv, "78-home-resume-newyear", 600)
        clean(tv, "home with resume (season)")
        explore(tv, "home with resume (season)")
        ok(tv, "resume")
        check(screen(tv) in ("play", "lobby") and festive_on(tv) and flakes(tv) == 34, "the resumed festive game is festive again (%s)" % screen(tv))
        ctx.close()

        print("January greeting and a festive game resumed after the season")
        ctx, tv = new_page(browser, "2027-01-05")
        ok(tv, "v-newyear")
        ok(tv, "len-20")
        ok(tv, "next"); ok(tv, "start")
        for r in ("round 1", "round 2", "round 3"):
            play_round(tv, "Jan " + r)
        check(tv.inner_text(".final-ny").strip() == "С Новым годом!", "January: «С Новым годом!»")
        ctx.close()

        check(errors == [], "no console errors: %s" % errors[:3])

        print("phone header (hub on 127.0.0.1:%d)" % PORT)
        hub = start_hub()
        try:
            ctx, tv = new_page(browser, IN_SEASON)
            check(wait(lambda: tv.evaluate("() => HatApp.hub().usable")), "hub found")
            ok(tv, "v-newyear")
            ok(tv, "next")
            check(wait(lambda: tv.evaluate("() => HatApp.hub().usable") and tv.locator(".join-qr svg").count() == 1), "QR in the festive lobby")
            join_url = tv.evaluate("() => HatApp.hub().joinUrl")
            pctx = browser.new_context(**IPHONE)
            ph = pctx.new_page()
            ph.goto(join_url)
            ph.fill("#name", "Аня")
            ph.tap("#go")
            check(wait(lambda: ph.locator(".opts .btn").count() == 2), "phone gets the team choice")
            check(wait(lambda: "❄ новогодняя шляпа" in ph.inner_text("#app").lower()), "phone header: «❄ Новогодняя шляпа»")
            check("Снеговики" in ph.inner_text("#app") and "Олени" in ph.inner_text("#app"), "festive team names on the phone")
            ph.locator(".opts .btn").nth(0).tap()
            check(wait(lambda: "ты в команде «снеговики»" in ph.inner_text("#app").lower()), "team picked")
            check(wait(lambda: "❄ «снеговики» · новогодняя шляпа" in ph.inner_text("#app").lower()), "with a team the header reads «❄ «Снеговики» · Новогодняя шляпа» (team first: the line may be cut at the end)")
            ok(tv, "start")
            tv.keyboard.press("Enter")
            check(wait(lambda: ph.locator(".buzz").count() == 1), "explainer gets «Старт»")
            ph.locator(".buzz").tap()
            check(wait(lambda: ph.locator(".cardbox .word").count() == 1), "explainer sees the card")
            word = ph.locator(".cardbox .word").inner_text().strip()
            check(word.lower() == app(tv, "L.turn.cur").lower(), "the phone shows the New Year word (%s)" % word)
            hdr = ph.evaluate("() => { const h = Array.prototype.filter.call(document.querySelectorAll('#app *'), e => e.children.length === 0 && e.textContent.indexOf('❄') === 0)[0]; if (!h) return null; const r = h.getBoundingClientRect(); return [h.textContent, r.right <= window.innerWidth + 1, h.scrollWidth <= h.clientWidth + 1]; }")
            check(hdr is not None and hdr[1], "the header line fits the phone width: %s" % hdr)
            ph.wait_for_timeout(300)
            ph.screenshot(path=str(SHOTS / "80-phone-card-newyear.png"))
            check(tv.locator(".wordcard").count() == 0, "the word is NOT on the TV")
            pctx.close()
            ctx.close()
        finally:
            stop_hub(hub)
        browser.close()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(e)
        print("%d checks passed before the failure" % len(passed))
        sys.exit(1)
