#!/usr/bin/env python3
"""New Year mode («Новогодний режим», 0.2.0), keyboard only, no hub.   python3 tests/test_newyear.py

The page clock is shifted with an init script (Date is replaced), so the season can be tested on any day:
tile in season on «авто», hidden out of season, forced by «всегда», hidden by «выкл»; a festive run of
12 pairs from the home tile; a single festive theme from the themes list with its own record;
the settings toggles; snow on/off; no text under 28 px; no console errors."""
import json
import subprocess
from playwright.sync_api import sync_playwright
from common import *

errors, requests = [], []
IN_SEASON = "2026-12-20T18:30:00"
NEW_YEAR = "2027-01-03T12:00:00"
LAST_DAY = "2027-01-15T22:00:00"
OFF_SEASON = "2027-03-10T12:00:00"
JAN_16 = "2027-01-16T09:00:00"


def newyear_data():
    return bundled("HL_NEWYEAR")


NY = newyear_data()
NY_BY_TITLE = {c["title"]: c for c in NY["categories"]}
NY_IDS = {c["id"] for c in NY["categories"]}


def read_ny(page):
    r = page.evaluate(JS_ROUND)
    cat = NY_BY_TITLE[r["eyebrow"].split(" · ")[0]]
    vals = {it["name"]: it["v"] for it in cat["items"]}
    a, b = r["names"][0], r["names"][-1]
    r.update(cat=cat, a=a, b=b, av=vals[a], bv=vals[b], right="hi" if vals[b] > vals[a] else "lo")
    return r


def has_tile(page):
    return page.evaluate("() => !!document.querySelector('[data-screen=home]:not([hidden]) [data-id=newyear]')")


def snow_count(page):
    return page.evaluate("() => TV.current().root.querySelectorAll('.hl-snow .hl-flake').length")


def ny_cat_tiles(page):
    return page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.hl-cat--ny .tv-tile-title')).map(e => e.textContent)")


JS_SNOW_SAFE = """() => {
  const layer = TV.current().root.querySelector('.hl-snow');
  if (!layer) return 'no snow';
  const cs = getComputedStyle(layer);
  if (cs.zIndex !== '-1') return 'z-index ' + cs.zIndex;
  if (cs.pointerEvents !== 'none') return 'pointer-events ' + cs.pointerEvents;
  const bad = [];
  layer.querySelectorAll('.hl-flake').forEach(f => {
    const a = getComputedStyle(f).animationName;
    if (!/^hl-fall-/.test(a)) bad.push('anim ' + a);
  });
  /* the cards that carry the numbers are opaque, so a flake behind them is never visible */
  TV.current().root.querySelectorAll('.hl-card').forEach(c => {
    const bg = getComputedStyle(c).backgroundColor;
    if (/rgba\\(.*, 0(\\.\\d+)?\\)$/.test(bg)) bad.push('card background not opaque ' + bg);
  });
  if (document.querySelector('canvas')) bad.push('canvas used');
  return bad.join('; ');
}"""


JS_IN_VIEW = """() => { const r = TV.focused().getBoundingClientRect(), v = TV.current().root.querySelector('.tv-scroll').getBoundingClientRect();
  return r.top >= v.top - 1 && r.bottom <= v.bottom + 1; }"""

JS_SCROLL_CLIP = """() => {
  const bad = [], v = TV.current().root.querySelector('.tv-scroll').getBoundingClientRect();
  TV.current().root.querySelectorAll('.tv-tile').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.bottom < v.top || r.top > v.bottom) return;                  /* scrolled away: fine */
    if (r.left < 40 || r.right > 1880) bad.push('off-stage ' + el.textContent.slice(0, 30));
    if (el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4) bad.push('overflow ' + el.textContent.slice(0, 30));
  });
  return bad;
}"""


def tidy_scroll(page, label):
    """tidy() for a scrolling list: tiles scrolled out of the viewport are allowed to be off the stage."""
    small = page.evaluate(JS_SMALL)
    check(not small, "%s: no text under 28px" % label, small[:4])
    bad = page.evaluate(JS_SCROLL_CLIP)
    check(not bad, "%s: visible tiles not clipped or overflowing" % label, bad[:4])


def open_page(browser, date, newyear=None, snow=None):
    ctx, page = new_page(browser, errors=errors, requests=requests, newyear=newyear, date=date)
    if snow is not None:
        page.evaluate("(v) => TV.store.set('snow', v)", snow)
        page.evaluate("() => TV.refresh()")
        page.wait_for_timeout(200)
    return ctx, page


def to_settings(page):
    """home -> «Настройки» (the right-hand button in the bottom row)."""
    for _ in range(6):
        key(page, "down")
    key(page, "right"); key(page, "Enter", 400)
    check(screen(page) == "settings", "settings open")


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        print("== in season (20 December), setting «авто» (a fresh TV)")
        ctx, page = open_page(browser, IN_SEASON)
        check(page.evaluate("() => new Date().getMonth() === 11 && new Date().getDate() === 20"), "the page clock says 20 December")
        check(page.evaluate("() => TV.store.get('newyear', 'auto')") == "auto", "a fresh TV is on «авто»")
        check(has_tile(page), "the festive tile is on the home screen")
        check(T("Играть") in focus_text(page), "focus still starts on «Играть»")
        check(snow_count(page) >= 20, "snow falls on the home screen (%d flakes)" % snow_count(page))
        check(page.evaluate(JS_SNOW_SAFE) == "", "snow: behind the content, no pointer events, CSS transform animation only, no canvas", page.evaluate(JS_SNOW_SAFE))
        check(T("С наступающим!") in t(page, ".hl-home-ny"), "December greeting «С наступающим!»", t(page, ".hl-home-ny"))
        n = explore(page, "home (New Year)")
        check(n == 7, "home has 7 focusables in season (with the language switch)", n)
        tidy(page, "home (New Year)")
        key(page, "down")
        check(T("Новогодняя игра") in focus_text(page), "▼ from «Играть» lands on «Новогодняя игра»")
        shot(page, "70-home-newyear")
        key(page, "up")

        print("== themes list in season")
        key(page, "Enter", 400)
        check(screen(page) == "cats", "theme list opens")
        titles = ny_cat_tiles(page)
        check(titles == [NY["title"]] + [c["title"] for c in NY["categories"]], "festive tiles: «%s» + %d themes, after the regular ones" % (NY["title"], len(NY["categories"])), titles)
        names = page.evaluate("() => TV.focusables().map(e => e.querySelector('.tv-tile-title').textContent)")
        check(names[:9] == [T("Всё подряд")] + [c["title"] for c in DATA["categories"]], "regular themes keep their places")
        explore(page, "themes (New Year)")
        tidy_scroll(page, "themes (New Year), top")
        i = names.index(T("Где холоднее"))
        for _ in range(i // 3):
            key(page, "down")
        for _ in range(i % 3):
            key(page, "right")
        check(T("Где холоднее") in focus_text(page), "focus on «Где холоднее»")
        page.wait_for_timeout(400)
        tidy_scroll(page, "themes (New Year), scrolled to the festive rows")
        check(page.evaluate(JS_IN_VIEW), "the focused festive tile is scrolled fully into view")
        shot(page, "74-cats-newyear")

        print("== a single festive theme: «Где холоднее» (temperatures, ▲ теплее / ▼ холоднее)")
        key(page, "Enter", 600)
        check(screen(page) == "game", "the festive theme starts")
        wait_ready(page)
        check(page.evaluate("() => TV.current().root.classList.contains('hl-ny')"), "festive look on the game screen")
        check(snow_count(page) >= 20, "snow falls in the game")
        check(page.evaluate("() => Array.from(document.querySelectorAll('.hl-pick')).map(e => e.textContent)") == [T("Теплее"), T("Холоднее")], "buttons say «Теплее / Холоднее»")
        temps = []
        for k in range(5):
            wait_ready(page)
            r = read_ny(page)
            check(r["cat"]["id"] == "ny_cold", "pair %d is from «Где холоднее»" % (k + 1))
            check(abs(r["av"] - r["bv"]) >= 5, "pair %d differs by at least 5 °C (%s %d / %s %d)" % (k + 1, r["a"], r["av"], r["b"], r["bv"]))
            if k == 0:
                tidy(page, "cold: question")
                shot(page, "75-game-cold")
            answer(page, r["right"])
            page.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
            temps.append(page.evaluate("() => Array.from(document.querySelectorAll('.hl-slot--b .hl-numrow')).map(e => e.textContent).pop()"))
            if k == 0:
                tidy(page, "cold: reveal")
                shot(page, "76-game-cold-reveal")
        check(all("°C" in x for x in temps) and any(x.startswith("−") or x.startswith("+") or x.startswith("0") for x in temps), "temperatures read like «−39 °C» / «+27 °C»", temps)
        wait_ready(page)
        r = read_ny(page)
        answer(page, "lo" if r["right"] == "hi" else "hi")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        check(page.evaluate("() => TV.store.get('rec', {}).ny_cold") == 5, "the theme keeps its own record (5)")
        check("°C" in t(page, ".hl-res-miss"), "the missed pair is shown with degrees", t(page, ".hl-res-miss"))
        key(page, "right"); key(page, "Enter", 400)
        check(screen(page) == "cats", "«Другая тема» returns to the themes")
        check("5" in t(page, "[data-id=cat-ny_cold] .hl-cat-rec"), "the tile shows the record", t(page, "[data-id=cat-ny_cold] .hl-cat-rec"))
        key(page, "Escape", 400)
        check(screen(page) == "home", "Back to home")

        print("== «Новогодняя игра» from the home tile: a festive run of 12 pairs, then a miss")
        key(page, "down"); key(page, "Enter", 600)
        check(screen(page) == "game", "the festive mix starts")
        check(T("Всё новогоднее") in t(page, ".tv-title-sub"), "header says «Всё новогоднее»")
        seen, cats = set(), []
        for k in range(13):
            wait_ready(page)
            r = read_ny(page)
            c = r["cat"]
            g = abs(r["av"] - r["bv"]) if c["gap"]["mode"] == "abs" else max(r["av"], r["bv"]) / min(r["av"], r["bv"])
            assert c["gap"]["min"] <= g <= c["gap"]["max"], "unfair festive pair %s / %s" % (r["a"], r["b"])
            assert (c["id"], r["b"]) not in seen, "«%s» repeated" % r["b"]
            seen.add((c["id"], r["b"])); seen.add((c["id"], r["a"]))
            cats.append(c["id"])
            bad = page.evaluate(JS_CLIP)
            assert not bad, "layout problem with %s / %s: %s" % (r["a"], r["b"], bad[:3])
            assert page.evaluate("() => TV.current().root.querySelectorAll('.hl-card--ny').length") >= 2, "festive cards"
            if k == 1:
                tidy(page, "festive mix: question")
                check(page.evaluate(JS_SNOW_SAFE) == "", "snow stays behind the cards in the game", page.evaluate(JS_SNOW_SAFE))
                shot(page, "71-game-newyear")
            ok = k < 12
            answer(page, r["right"] if ok else ("lo" if r["right"] == "hi" else "hi"))
            page.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent !== ''", timeout=4000)
            verdict = page.evaluate("() => document.querySelector('.hl-verdict').textContent")
            assert (T("Верно") in verdict) == ok, "verdict %r for %s / %s" % (verdict, r["a"], r["b"])
            if k == 2:
                tidy(page, "festive mix: reveal")
                shot(page, "71b-game-newyear-reveal")
        check(True, "12 fair festive pairs answered right by keyboard, no repeats, then a miss")
        check(set(cats) <= NY_IDS and len(set(cats)) >= 3, "only festive themes, at least 3 of them in 13 pairs (%s)" % sorted(set(cats)))
        check(all(cats[i] == cats[i + 1] for i in (0, 1, 3, 4)), "a theme stays for three pairs")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=6000)
        page.wait_for_timeout(400)
        check(page.evaluate("() => TV.store.get('rec', {}).newyear") == 12, "«Всё новогоднее» record = 12")
        check(T("С наступающим!") in t(page, ".hl-res-ny") and snow_count(page) >= 20, "festive result: greeting and snow")
        tidy(page, "festive result")
        explore(page, "festive result")
        shot(page, "72-result-newyear")
        key(page, "Enter", 600)
        check(screen(page) == "game" and T("Всё новогоднее") in t(page, ".tv-title-sub"), "«Ещё раз» replays the festive mix")
        key(page, "Escape", 300)
        check(page.evaluate("() => TV.dialogOpen()"), "Back asks before abandoning")
        key(page, "right"); key(page, "Enter", 500)
        check(screen(page) == "home", "abandoning with an empty streak returns home")
        check(T("рекорд 12") in t(page, "[data-id=newyear] .tv-tile-sub"), "the home tile shows the festive record", t(page, "[data-id=newyear] .tv-tile-sub"))

        print("== settings: «Новогодний режим» and «Снег»")
        to_settings(page)
        explore(page, "settings (0.2)")
        tidy(page, "settings (0.2)")
        key(page, "down")
        check(T("Новогодний режим") in focus_text(page) and T("авто") in focus_text(page), "«Новогодний режим: авто»", focus_text(page))
        check(T("показаны до 15 января") in t(page, ".hl-set-side"), "side card: festive themes shown until 15 January")
        shot(page, "77-settings-newyear")
        key(page, "Enter", 200)
        check(T("всегда") in focus_text(page) and page.evaluate("() => TV.store.get('newyear')") == "on", "OK → «всегда»")
        key(page, "Enter", 200)
        check(T("выключен") in focus_text(page) and page.evaluate("() => TV.store.get('newyear')") == "off", "OK → «выключен»")
        check(T("спрятаны") in t(page, ".hl-set-side"), "side card: festive themes hidden")
        key(page, "Escape", 400)
        check(screen(page) == "home" and not has_tile(page), "«выкл» hides the tile even in December")
        check(snow_count(page) == 0, "…and the snow")
        key(page, "Enter", 400)
        check(ny_cat_tiles(page) == [], "…and the festive themes in the list")
        key(page, "Escape", 300)
        to_settings(page)
        key(page, "down"); key(page, "Enter", 200)
        check(T("авто") in focus_text(page) and page.evaluate("() => TV.store.get('newyear')") == "auto", "OK → back to «авто»")
        key(page, "down")
        check(T("Снег") in focus_text(page) and T("идёт") in focus_text(page), "«Снег: идёт»")
        key(page, "Enter", 200)
        check(T("выключен") in focus_text(page) and page.evaluate("() => TV.store.get('snow')") is False, "OK turns the snow off")
        key(page, "Escape", 400)
        check(has_tile(page) and snow_count(page) == 0, "tile back on «авто», no snow on home")
        for _ in range(5):
            key(page, "up")                  # up to the language switch in the header
        key(page, "down")
        if page.evaluate("() => TV.focused().getAttribute('data-id')") == "play":
            key(page, "down")
        check(T("Новогодняя игра") in focus_text(page), "focus on the festive tile")
        key(page, "Enter", 600)
        wait_ready(page)
        check(snow_count(page) == 0 and page.evaluate("() => TV.current().root.classList.contains('hl-ny')"), "festive game without snow (colours stay)")
        shot(page, "78-game-newyear-nosnow")
        key(page, "Escape", 300); key(page, "right"); key(page, "Enter", 500)
        ctx.close()

        print("== the season's edges and «всегда» / «выкл»")
        for date, mode, want, label in [
            (NEW_YEAR, None, True, "3 January, «авто»: shown"),
            (LAST_DAY, None, True, "15 January, «авто»: shown (last day)"),
            (JAN_16, None, False, "16 January, «авто»: hidden"),
            (OFF_SEASON, None, False, "10 March, «авто»: hidden"),
            (OFF_SEASON, "on", True, "10 March, «всегда»: shown"),
            (IN_SEASON, "off", False, "20 December, «выкл»: hidden"),
            ("2027-12-01T00:05:00", None, True, "1 December, «авто»: shown (first day)"),
            ("2027-11-30T23:30:00", None, False, "30 November, «авто»: hidden"),
        ]:
            ctx, page = open_page(browser, date, newyear=mode)
            check(has_tile(page) == want, label)
            if not want:
                check(snow_count(page) == 0 and page.evaluate("() => TV.focusables().length") == 6, label + " — home is the 0.1 home (5 buttons + the language switch, no snow)")
                key(page, "Enter", 400)
                check(ny_cat_tiles(page) == [], label + " — no festive themes in the list")
                if date == OFF_SEASON:
                    tidy(page, "themes out of season (nothing scrolls)")
                    shot(page, "79-cats-off-season")
                key(page, "Escape", 300)
            else:
                tidy(page, label)
                if date == NEW_YEAR:
                    check(T("С Новым годом!") in t(page, ".hl-home-ny"), "January greeting «С Новым годом!»", t(page, ".hl-home-ny"))
                    shot(page, "73-home-newyear-january")
                if mode == "on":
                    check(T("включён") in t(page, ".hl-home-ny"), "out of season the line says the mode is on", t(page, ".hl-home-ny"))
                    shot(page, "73b-home-newyear-forced")
            ctx.close()

        print("== the daily game is not affected by the season")
        ctx, page = open_page(browser, IN_SEASON)
        d_on = page.evaluate("() => HL.plan(HL.localizeSet(HL_BUNDLED).categories, TV.rng('hl-daily-' + TV.dayNumber()), 10).map(r => r.cat.id)")
        check(all(not c.startswith("ny_") for c in d_on), "daily plan has no festive themes")
        key(page, "down"); key(page, "down"); key(page, "Enter", 600)
        wait_ready(page)
        check(page.evaluate("() => TV.current().params.mode") == "daily" and snow_count(page) == 0, "daily game opens without the festive look")
        ctx.close()

        print("== scaled window (1280x720) in season")
        c2 = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        p2 = c2.new_page()
        p2.add_init_script(JS_FAKE_DATE % json.dumps(IN_SEASON))
        p2.add_init_script("try{localStorage.setItem('PARTY_URL', %s)}catch(e){}" % json.dumps(DEAD_HUB))
        p2.goto(URL)
        p2.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        p2.wait_for_timeout(400)
        check(has_tile(p2), "festive tile at 1280x720")
        tidy(p2, "home 720p (New Year)")
        c2.close()

        browser.close()

    real = [e for e in errors]
    check(not real, "no console errors", real[:5])
    foreign = [u for u in requests if not u.startswith("file://") and not u.startswith(DEAD_HUB)]
    check(not foreign, "no network requests except the (absent) hub", foreign[:5])
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
