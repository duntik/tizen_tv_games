#!/usr/bin/env python3
"""«Кадр» New Year mode: the tile appears 1 Dec – 15 Jan by the TV clock (pinned through window.KADR_TODAY), settings
«авто / всегда / выключен» and «Снег», the festive lobby and game (gold accent, garland, light CSS snow behind the
content), the «Новогоднее кино» category (only in season, description without examples — a surprise), festive games
draw only New Year films, both with frames (hub + fake TMDB) and offline (plot).

    python3 tests/test_newyear.py
"""
import sys, time, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from test_solo import st, wait_for, tv_text, look_ok, answer_digit, end_game
from playwright.sync_api import sync_playwright


def has_tile(tv):
    return tv.evaluate("() => !!document.querySelector('[data-id=\"mode-ny\"]')")


def ny_titles(tv):
    return tv.evaluate("() => KADR.items().concat(KADR.plot()).filter(i => i.cats.indexOf('newyear') >= 0).map(i => i.t)")


def main():
    tmdb = start_tmdb()
    hub = start_hub()
    wait_pack()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            print("== season by the TV clock")
            for day, want in (("2026-11-30", False), ("2026-12-01", True), ("2026-12-20", True), ("2027-01-15", True), ("2027-01-16", False), ("2026-07-01", False)):
                ctx, tv = tv_page(b, day=day, hub=False)
                attach(tv, tolerate_hub=True)
                tv.goto(URL); tv.wait_for_timeout(600)
                check(has_tile(tv) == want, "%s: New Year tile %s" % (day, "shown" if want else "hidden"))
                ctx.close()

            ctx, tv = tv_page(b, day="2026-12-20")
            attach(tv)
            tv.goto(URL); wait_for(tv, "KADR.pack().frames > 100")
            tv.wait_for_timeout(300)
            tile = tv.evaluate("() => document.querySelector('[data-id=\"mode-ny\"]').innerText")
            check(L("Праздничная подборка — сюрприз", "A festive selection — a surprise") in tile, "tile description: «Праздничная подборка — сюрприз»")
            titles = ny_titles(tv)
            check(len(titles) >= 20 and not any(t in tile for t in titles), "tile names no film (%d New Year films kept secret)" % len(titles))
            check(focus_id(tv) == "mode-frame", "the frame mode keeps the focus; New Year tile is an extra")
            shot(tv, "50-home-newyear"); look_ok(tv, "home ny"); explore(tv, "home ny")
            check(not tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "home itself stays in the normal look")

            print("== festive lobby and categories")
            ok(tv, "mode-ny"); tv.wait_for_timeout(500)
            check(screen(tv) == "lobby" and L("новогодний кинозал", "christmas cinema") in tv_text(tv).lower(), "festive lobby")
            stage = tv.evaluate("""() => { const s = document.querySelector('.tv-stage'), l = document.querySelector('.ny-layer');
              return {ny: s.classList.contains('is-ny'), flakes: document.querySelectorAll('.ny-layer .ny-flake').length,
                      garland: !!document.querySelector('.ny-garland'), pe: l ? getComputedStyle(l).pointerEvents : null,
                      behind: l ? Array.prototype.indexOf.call(s.children, l) < Array.prototype.indexOf.call(s.children, document.querySelector('.tv-screen')) : false,
                      accent: getComputedStyle(s).getPropertyValue('--accent').trim()}; }""")
            check(stage["ny"] and stage["garland"] and 20 <= stage["flakes"] <= 40, "festive look: garland and %d snowflakes" % stage["flakes"])
            check(stage["pe"] == "none" and stage["behind"], "snow layer behind the screens, pointer-events none")
            check(stage["accent"] == "#ffd36b", "gold accent")
            anim = tv.evaluate("() => { const f = document.querySelector('.ny-flake'); const k = getComputedStyle(f).animationName; return k; }")
            check(anim.startswith("ny-fall"), "flakes fall with a transform animation")
            shot(tv, "51-lobby-newyear"); look_ok(tv, "lobby ny"); explore(tv, "lobby ny")
            check(L("Новогоднее кино", "Christmas films") in tv.evaluate("() => document.querySelector('[data-id=\"opt-cats\"]').innerText"), "festive lobby: «Новогоднее кино» chosen")
            ok(tv, "opt-cats"); tv.wait_for_timeout(300)
            cats = tv.evaluate("() => Array.from(document.querySelectorAll('.cat-tile')).map(t => t.innerText)")
            check(len(cats) == L(7, 6) and any(L("Новогоднее кино", "Christmas films") in c for c in cats), "in season: 7 categories, New Year included")
            nyc = [c for c in cats if L("Новогоднее кино", "Christmas films") in c][0]
            check(L("сюрприз", "surprise") in nyc and not any(t in nyc for t in titles), "category description without examples")
            shot(tv, "52-cats-newyear"); look_ok(tv, "cats ny")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)

            print("== festive frame game")
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.festive && G.cfg.cats.join() === 'newyear'"), "festive game, New Year films only")
            check(st(tv, "G.seq.every(id => KADR.items().filter(i => i.id === id)[0].cats.indexOf('newyear') >= 0)"), "every frame is from a New Year film")
            check(tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny') && !!document.querySelector('.tv-title .ny-inline')"), "game: festive look, snowflake in the title")
            tv.wait_for_timeout(3500)
            shot(tv, "53-game-newyear"); look_ok(tv, "game ny")
            answer_digit(tv, True)
            shot(tv, "54-reveal-newyear")
            end_game(tv)
            check(not tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "back home: normal look again")

            print("== settings")
            ok(tv, "prefs"); tv.wait_for_timeout(300)
            ok(tv, "snow"); tv.wait_for_timeout(200)
            check(tv.evaluate("() => localStorage.getItem('tv.kadr.snow')") == "false", "snow off stored")
            ok(tv, "nymode"); tv.wait_for_timeout(150)
            ok(tv, "nymode"); tv.wait_for_timeout(150)
            check(json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.nymode')")) == "off", "New Year mode: auto → always → off")
            shot(tv, "55-prefs-newyear-off")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(400)
            check(not has_tile(tv), "«выключен» hides the tile in December")
            ok(tv, "prefs"); tv.wait_for_timeout(300); ok(tv, "nymode"); tv.wait_for_timeout(150)
            tv.keyboard.press("Escape"); tv.wait_for_timeout(400)
            check(has_tile(tv), "«авто» shows it again")
            ok(tv, "mode-ny"); tv.wait_for_timeout(500)
            check(tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny') && document.querySelectorAll('.ny-flake').length === 0"), "snow off: festive look without flakes")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            ctx.close()

            ctx, tv = tv_page(b, day="2026-07-01", storage={"tv.kadr.nymode": "on"})
            attach(tv)
            tv.goto(URL); wait_for(tv, "KADR.pack().frames > 100")
            check(has_tile(tv), "«всегда» shows the tile in July")
            ctx.close()

            print("== festive without frames (plot)")
            ctx, tv = tv_page(b, day="2027-01-05", hub=False)
            attach(tv, tolerate_hub=True)
            tv.goto(URL); tv.wait_for_timeout(3200)
            ok(tv, "mode-ny"); tv.wait_for_timeout(500)
            check(L("По описанию", "From the plot") in tv.evaluate("() => document.querySelector('[data-id=\"opt-mode\"]').innerText"), "no frames: the festive lobby switches to «По описанию»")
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.mode === 'plot' && G.seq.every(id => KADR.plot().filter(i => i.id === id)[0].cats.indexOf('newyear') >= 0)"), "festive plot game: New Year films")
            shot(tv, "56-plot-newyear-offline"); look_ok(tv, "plot ny")
            end_game(tv)
            ctx.close()
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
