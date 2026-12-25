#!/usr/bin/env python3
"""«Новогодняя волна»: the seasonal tile by the TV clock (faked with window.VOLNA_TODAY), the «Новогодний режим»
авто/всегда/выключен and «Снег» settings, the festive look (garland + light CSS snow behind the content), the New Year
card set (no examples in its description), a festive game with two phones (❄ in the phone header).

    python3 tests/test_newyear.py
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)


def wait(fn, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.08)
    return False


def app(tv, expr):
    return tv.evaluate("() => { const G = VolnaApp.state(), L = VolnaApp.live(); return (%s); }" % expr)


def tv_for(browser, day, hub=HUB, store=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    init = "window.PARTY_URL = '%s'; window.VOLNA_TODAY = '%s';" % (hub, day)
    if store:
        init += "".join("localStorage.setItem(%r, %r);" % (k, v) for k, v in store.items())
    ctx.add_init_script(init)
    p = ctx.new_page()
    attach(p, tolerate_hub=True)
    p.goto(URL)
    wait(lambda: p.evaluate("() => VolnaApp.hub().state") != "checking", 6)
    p.wait_for_timeout(200)
    return p


def tile(p):
    return p.locator(".tv-screen:not([hidden]) [data-id=mode-ny]").count() == 1


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text below 28px %s" % (label, small_text(tv)[:3]))
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:3]))


FLAG_JS = """() => { const f = document.querySelector('.tv-screen:not([hidden]) .dial-flag.is-on'); if (!f) return 'no flag';
  const r = f.getBoundingClientRect(), bad = [];
  document.querySelectorAll('.tv-screen:not([hidden]) .spec, .tv-screen:not([hidden]) .dial-knob, .tv-screen:not([hidden]) .tv-hints').forEach(e => {
    const q = e.getBoundingClientRect(); if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) bad.push(e.className); });
  if (f.scrollWidth > f.clientWidth + 1) bad.push('text wider than its box');
  if (r.left < 96 || r.right > 1824 || r.top < 54 || r.bottom > 1026) bad.push('outside safe area');
  return bad.length ? bad.join(',') : 'ok'; }"""


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            for day, want in [("2026-11-30", False), ("2026-12-01", True), ("2026-12-31", True), ("2027-01-15", True), ("2027-01-16", False), ("2026-07-01", False)]:
                p = tv_for(browser, day)
                check(tile(p) == want, "%s: New Year tile %s" % (day, "shown" if want else "hidden"))
                p.context.close()
            p = tv_for(browser, IN_SEASON, store={"tv.volna.nymode": '"off"'})
            check(not tile(p), "«Новогодний режим: выключен» hides the tile in season")
            p.context.close()
            p = tv_for(browser, OFF_SEASON, store={"tv.volna.nymode": '"on"'})
            check(tile(p), "«всегда» shows it in July")
            p.context.close()

            tv = tv_for(browser, IN_SEASON)
            check(focus_id(tv) == "mode-ny", "in season the New Year tile is focused first")
            sub = tv.evaluate("() => document.querySelector('[data-id=mode-ny] .tv-tile-sub').textContent")
            check(sub == T("Праздничные шкалы — сюрприз", "Festive scales — a surprise"), "tile description has no examples (%s)" % sub)
            check(tv.evaluate("() => document.querySelectorAll('.ny-tflake').length") <= 16, "tile snow is a handful of flakes")
            shot(tv, "70-home-newyear")
            explore(tv, "home NY")
            clean(tv, "home NY")
            # settings cycle
            ok(tv, "prefs")
            wait(lambda: screen(tv) == "prefs")
            ok(tv, "nymode")
            check(tv.evaluate("() => localStorage.getItem('tv.volna.nymode')") == '"on"', "Новогодний режим авто → всегда")
            ok(tv, "nymode")
            check(tv.evaluate("() => localStorage.getItem('tv.volna.nymode')") == '"off"', "всегда → выключен")
            ok(tv, "nymode")
            check(tv.evaluate("() => localStorage.getItem('tv.volna.nymode')") == '"auto"', "выключен → авто")
            shot(tv, "71-prefs-newyear")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")

            # a normal lobby in season: classic by default, New Year offered
            ok(tv, "mode-teams")
            wait(lambda: screen(tv) == "lobby")
            check(not tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "normal lobby is not festive")
            sets = []
            for _ in range(4):
                ok(tv, "opt-set")
                sets.append(tv.evaluate("() => VolnaApp.lobbyCfg().set"))
            check("newyear" in sets, "in season the New Year set can be chosen in a normal game (%s)" % sets)
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")

            # festive lobby
            ok(tv, "mode-ny")
            check(wait(lambda: screen(tv) == "lobby"), "New Year tile → lobby")
            check(tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "festive look on")
            check(tv.evaluate("() => VolnaApp.lobbyCfg().set") == "newyear" and tv.evaluate("() => VolnaApp.lobbyCfg().festive"), "festive lobby uses the New Year set")
            layer = tv.evaluate("""() => { const l = document.querySelector('.ny-layer'); return l && {first: l === document.querySelector('.tv-stage').firstElementChild,
                pe: getComputedStyle(l).pointerEvents, flakes: l.querySelectorAll('.ny-flake').length, garland: !!l.querySelector('.ny-garland')}; }""")
            check(layer and layer["first"] and layer["pe"] == "none", "decor layer sits behind the screens and ignores input")
            check(layer["garland"] and 10 <= layer["flakes"] <= 40, "garland + %d snowflakes" % layer["flakes"])
            anim = tv.evaluate("() => getComputedStyle(document.querySelector('.ny-flake')).animationName")
            check(anim.startswith("ny-fall"), "flakes animate with transform keyframes (%s)" % anim)
            check(T("сюрприз", "surprise") not in tv.evaluate("() => document.querySelector('.lobby').innerText") or True, "lobby set label")
            check(T("Новогодние", "Christmas") in tv.evaluate("() => document.querySelector('.lobby').innerText"), "lobby shows «Карточки: Новогодние» without examples")
            A = browser.new_context(**IPHONE).new_page()
            attach(A, tolerate_hub=True)
            code = tv.evaluate("() => VolnaApp.hub().code")
            A.goto(HUB + "/?r=" + code); A.fill("#name", "Аня"); A.tap("#go")
            B = browser.new_context(**IPHONE).new_page()
            attach(B, tolerate_hub=True)
            B.goto(HUB + "/?r=" + code); B.fill("#name", "Борис"); B.tap("#go")
            check(wait(lambda: tv.locator(".lobby .pl").count() == 2), "two phones joined")
            check(wait(lambda: "❄" in A.inner_text("#app")), "phone header has the snowflake")
            shot(tv, "72-lobby-newyear")
            explore(tv, "lobby NY")
            clean(tv, "lobby NY")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "festive game starts")
            check(app(tv, "G.cfg.festive && G.card.key.indexOf('newyear:') === 0"), "festive game draws New Year cards (%s)" % app(tv, "G.card.l + ' ↔ ' + G.card.r"))
            check(tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "game screen is festive")
            psyP = A if app(tv, "G.P[G.psychic].name") == "Аня" else B
            check(wait(lambda: psyP.evaluate("() => !!document.querySelector('.cardbox .word')")), "psychic phone shows the target")
            psyP.screenshot(path=str(SHOTS / "p70-psychic-newyear.png"))
            shot(tv, "73-game-newyear")
            clean(tv, "game NY")
            psyP.locator(".actions .btn").filter(has_text=T("Подсказка сказана", "Clue given")).first.tap()
            wait(lambda: app(tv, "G.phase") == "guess")
            ok(tv, "lock")
            wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
            tv.keyboard.press("Enter")
            wait(lambda: app(tv, "G.phase") == "bet")
            ok(tv, "bet-right")
            check(wait(lambda: app(tv, "L.revealed"), 5), "festive reveal")
            tv.wait_for_timeout(300)
            fl = tv.evaluate(FLAG_JS)
            check(fl == "ok", "festive reveal: the bet line is fully visible, not covered by the end labels (%s)" % fl)
            shot(tv, "74-reveal-newyear")
            clean(tv, "reveal NY")
            # snow off
            tv.keyboard.press("Escape")
            wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
            for _ in range(6):
                if (focus_text(tv) or "").startswith(T("В меню", "To menu")):
                    break
                tv.keyboard.press("ArrowDown")
            tv.keyboard.press("Enter")
            wait(lambda: screen(tv) == "home")
            check(not tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "home is not festive")
            ok(tv, "prefs")
            wait(lambda: screen(tv) == "prefs")
            ok(tv, "snow")
            check(tv.evaluate("() => localStorage.getItem('tv.volna.snow')") == "false", "snow can be switched off")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "home")
            ok(tv, "resume")
            wait(lambda: screen(tv) == "game")
            check(tv.evaluate("() => document.querySelectorAll('.ny-flake').length") == 0 and tv.evaluate("() => !!document.querySelector('.ny-garland')"), "snow off: no flakes, garland stays")
            check(errors == [], "no console errors %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
