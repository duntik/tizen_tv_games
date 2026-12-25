#!/usr/bin/env python3
"""«Новогодний "Кто я?"»: the seasonal tile by the TV clock (faked with window.WHO_TODAY), the «Новогодний режим»
and «Снег» settings, the festive lobby (New Year set preselected, snow behind the content), a short festive game
with 3 phones on a real hub (127.0.0.1:8962 (English run) / 8963 (Russian run)), and the festive set offered in a normal game in season only.

    python3 tests/test_newyear.py
"""
import sys, time, re
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)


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


def page(browser, day, store=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    init = "window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (HUB, day)
    if store:
        init += "".join("localStorage.setItem('tv.whoami.%s', '%s');" % kv for kv in store.items())
    ctx.add_init_script(init)
    p = ctx.new_page()
    attach(p, tolerate_hub=True)
    p.goto(URL)
    p.wait_for_timeout(300)
    return ctx, p


def ny_tile(tv):
    return tv.locator('[data-id="mode-ny"]').count() == 1


def flakes(tv):
    return tv.evaluate("() => document.querySelectorAll('.tv-stage > .ny-layer .ny-flake').length")


def festive(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')")


def covers_nothing(tv, selector):
    return tv.evaluate("""(sel) => {
      for (const e of document.querySelectorAll('.tv-screen:not([hidden]) ' + sel)) {
        const r = e.getBoundingClientRect();
        for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.2, 0.5, 0.8]) {
          const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
          if (!hit || hit.closest('.ny-layer') || !(e.contains(hit) || hit.contains(e))) return (hit ? hit.className : 'null') + ' over ' + sel;
        }
      }
      return '';
    }""", selector)


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            # ---- visibility by date
            for day, want in [("2026-07-01", False), ("2026-11-30", False), ("2026-12-01", True), ("2026-12-25", True),
                              ("2027-01-15", True), ("2027-01-16", False)]:
                ctx, tv = page(browser, day)
                check(ny_tile(tv) == want, "%s: New Year tile %s" % (day, "shown" if want else "hidden"))
                if day == "2026-12-25":
                    wait(lambda: tv.evaluate("() => WhoApp.hub().usable"))
                    tv.wait_for_timeout(400)
                    shot(tv, "70-home-newyear")
                    explore(tv, "home (season)")
                    check(small_text(tv) == [], "home in season: no text under 28px")
                    check(not festive(tv), "home itself is not snowed over")
                if day == "2026-07-01":
                    shot(tv, "77-home-july")
                ctx.close()

            # ---- the setting: always / off / auto
            ctx, tv = page(browser, "2026-07-01")
            ok(tv, "prefs")
            check(wait(lambda: screen(tv) == "prefs"), "settings open")
            explore(tv, "prefs")
            ok(tv, "nymode")
            check(tv.evaluate("() => WhoApp.newYear().mode") == "on", "«Новогодний режим» → всегда")
            shot(tv, "76-prefs-newyear")
            check(small_text(tv) == [], "prefs: no text under 28px")
            tv.keyboard.press("Escape")
            check(wait(lambda: screen(tv) == "home" and ny_tile(tv)), "«всегда»: the tile appears in July")
            ok(tv, "prefs")
            ok(tv, "nymode")
            check(tv.evaluate("() => WhoApp.newYear().mode") == "off", "→ выключен")
            tv.keyboard.press("Escape")
            check(wait(lambda: screen(tv) == "home" and not ny_tile(tv)), "«выключен»: no tile")
            ctx.close()
            ctx, tv = page(browser, "2026-12-20", {"nymode": '"off"'})
            check(not ny_tile(tv), "«выключен» also hides it in December")
            ctx.close()

            # ---- festive lobby + snow toggle
            ctx, tv = page(browser, "2026-12-20")
            wait(lambda: tv.evaluate("() => WhoApp.hub().usable"))
            ok(tv, "mode-ny")
            check(wait(lambda: screen(tv) == "lobby"), "the New Year tile opens the lobby")
            check(festive(tv), "festive look on (gold accent class)")
            check(flakes(tv) == 32, "snow falls behind the lobby (%d flakes)" % flakes(tv))
            check(tv.evaluate("() => document.querySelector('.ny-layer').getBoundingClientRect().width") == 1920 and
                  tv.evaluate("() => getComputedStyle(document.querySelector('.ny-layer')).pointerEvents") == "none", "snow layer: full stage, pointer-events none")
            check(tv.evaluate("() => [...document.querySelectorAll('.ny-flake')].every(f => getComputedStyle(f).animationName.indexOf('ny-fall') === 0)"),
                  "flakes animate with transform keyframes")
            check(T("новогодняя игра", "christmas game") in tv.evaluate("() => document.querySelector('.tv-stage').innerText").lower(), "lobby says it is the New Year game")
            check(tv.evaluate("() => WhoApp.prefs().setsNY") == ["newyear"], "New Year set preselected")
            check(covers_nothing(tv, ".set-btn") == "" and covers_nothing(tv, ".qr-card") == "", "snow covers nothing")
            tv.wait_for_timeout(400)
            shot(tv, "71-lobby-newyear")
            check(small_text(tv) == [], "festive lobby: no text under 28px")
            ok(tv, "opt-sets")
            check(wait(lambda: screen(tv) == "sets"), "sets screen")
            check(tv.locator('[data-id="set-newyear"].is-on').count() == 1, "festive set is on")
            sub = tv.inner_text('[data-id="set-newyear"] .set-sub')
            ny = tv.evaluate("() => WhoApp.sets().find(s => s.id === 'newyear').cards.map(c => c.t)")
            check(not any(c in sub for c in ny) and T("сюрприз", "surprise") in sub, "festive set tile: no examples, «a surprise» (%s)" % sub)
            shot(tv, "75-sets-newyear")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "lobby")
            tv.keyboard.press("Escape")
            # Back with no players leaves at once
            check(wait(lambda: screen(tv) == "home"), "Back → home")
            check(not festive(tv) and flakes(tv) == 0, "home: festive look off again")
            ok(tv, "prefs")
            ok(tv, "snow")
            check(tv.evaluate("() => WhoApp.newYear().snow") is False, "«Снег» → выключен")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")
            ok(tv, "mode-ny")
            check(wait(lambda: screen(tv) == "lobby") and festive(tv) and flakes(tv) == 0, "snow off: festive colours, no flakes")
            tv.evaluate("() => TV.store.set('snow', true)")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")
            ok(tv, "mode-classic")
            check(wait(lambda: screen(tv) == "lobby") and not festive(tv), "normal game in season: normal look")
            ok(tv, "opt-sets")
            check(wait(lambda: tv.locator('[data-id="set-newyear"]').count() == 1), "…but the festive set can be added")
            check(tv.locator('[data-id="set-newyear"].is-on').count() == 0, "…and is not preselected")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "lobby")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")

            # ---- a short festive game with three phones
            ok(tv, "mode-ny")
            wait(lambda: screen(tv) == "lobby")
            code = tv.evaluate("() => WhoApp.hub().code")
            phones = []
            for n in ["Мама", "Папа", "Адам"]:
                pc = browser.new_context(**IPHONE)
                p = pc.new_page()
                attach(p, tolerate_hub=True)
                p.goto(HUB + "/?r=" + code + "&l=" + LANG)
                p.fill("#name", n)
                p.tap("#go")
                phones.append(p)
            check(wait(lambda: tv.locator(".pl").count() == 3), "three phones joined")
            tv.evaluate("() => WhoApp.setShowLead(2)")
            ok(tv, "opt-showSec")
            ok(tv, "opt-showSec")
            ok(tv, "opt-showSec")
            check(tv.evaluate("() => WhoApp.prefs().cfg.showSec") == 5, "show time 5 s")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "festive game starts")
            check(festive(tv), "festive look in the game")
            ny = tv.evaluate("() => WhoApp.sets().find(s => s.id === 'newyear').cards.map(c => c.t)")
            cards = tv.evaluate("() => WhoApp.state().seq.map(id => WhoApp.state().P[id].card.t)")
            check(all(c in ny for c in cards), "all cards are New Year cards %s" % cards)
            check(wait(lambda: phones[0].locator(".cardbox .word").count() == 1, 10), "card on the forehead")
            check("❄" in phones[0].inner_text("#header"), "phone header has the snowflake")
            tv.wait_for_timeout(200)
            shot(tv, "72-deal-newyear")
            phones[0].screenshot(path=str(SHOTS / (LANG + "-p70-card-newyear.png")))
            check(wait(lambda: tv.evaluate("() => WhoApp.state().phase") == "play", 12), "play")
            tv.wait_for_timeout(500)
            shot(tv, "73-play-newyear")
            check(small_text(tv) == [], "festive board: no text under 28px")
            check(covers_nothing(tv, ".pt") == "" and covers_nothing(tv, ".stage") == "", "snow covers no player tile")
            tv.keyboard.press("Escape")
            for _ in range(4):
                if (focus_text(tv) or "") == T("Закончить раунд", "End the round"):
                    break
                tv.keyboard.press("ArrowDown")
            tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "result"), "result")
            check(festive(tv), "festive result")
            tv.wait_for_timeout(400)
            shot(tv, "74-result-newyear")
            check(small_text(tv) == [], "festive result: no text under 28px")
            check(errors == [], "no console errors %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
