#!/usr/bin/env python3
"""«Хронология» — the seasonal New Year mode: «Новогодний зал», «Новогодние игры» (10 fixed decks),
festive look with CSS snow, the settings switch, and a party round in the festive hall.
Keyboard only on the TV page; the page clock is pinned with an init script.

    python3 tests/test_newyear.py         # ~3 min; screenshots 70-79 into shots/
"""
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

from common import GAME, IN_SEASON, KIT, OFF_SEASON, PARTY, SHOTS, check, clock_script, explore, focus_text, look, passed, screen, url, T, EN, LANG
from test_solo import JS_FIT, place, ready, state, visible_neighbours

DEAD_HUB = "http://127.0.0.1:8959"
PORT = 8956
HUB = "http://127.0.0.1:%d" % PORT
errors = []
requests = []
NOISE = ("Scripts may close only the windows", "ERR_CONNECTION_REFUSED", "ERR_EMPTY_RESPONSE", "ERR_CONNECTION_RESET",
         "Failed to load resource", "ERR_INCOMPLETE_CHUNKED")

JS_FIT_NY = JS_FIT.replace("Timeline.pool('all')", "Timeline.pool('newyear')")

# nothing that is drawn on top of a card / the hand / the slot / a year may be a snowflake
JS_SNOW_UNDER = """() => {
  const bad = [];
  const sel = '.tl-cur, .tl-card.is-near, .tl-slot, .tl-map-year, .tv-tile, .tv-btn, .res-score, .tl-hero, .tv-header';
  document.querySelectorAll(sel).forEach(el => {
    const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden') return;
    for (let i = 1; i < 6; i++) for (let j = 1; j < 4; j++) {
      const x = r.left + r.width * i / 6, y = r.top + r.height * j / 4;
      const top = document.elementFromPoint(x, y);
      if (top && top.closest('.tl-snow')) bad.push(el.className + ' @' + Math.round(x) + ',' + Math.round(y));
    }
  });
  return bad; }"""

JS_SNOW = """() => {
  const st = TV.stage(), snow = document.querySelector('.tl-snow');
  if (!snow) return { exists: false, on: st.classList.contains('tl-snowing') };
  const flakes = snow.querySelectorAll('.tl-flake');
  return { exists: true, on: st.classList.contains('tl-snowing'), shown: getComputedStyle(snow).display !== 'none',
           first: st.firstElementChild === snow, flakes: flakes.length, pe: getComputedStyle(snow).pointerEvents,
           anim: Array.prototype.every.call(flakes, f => getComputedStyle(f).animationName.indexOf('tl-fall') === 0),
           nofilter: Array.prototype.every.call(flakes, f => getComputedStyle(f).filter === 'none'),
           canvases: document.querySelectorAll('canvas').length,
           ny: st.classList.contains('tl-ny') }; }"""


def hook(page, name):
    page.on("console", lambda m: errors.append("%s console.%s: %s" % (name, m.type, m.text))
            if m.type in ("error", "warning") and not any(x in m.text for x in NOISE) else None)
    page.on("pageerror", lambda e: errors.append("%s pageerror: %s" % (name, e)))
    page.on("request", lambda r: requests.append(r.url))


def open_tv(browser, iso, name, hub=DEAD_HUB):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script(clock_script(iso))
    page = ctx.new_page()
    hook(page, name)
    page.goto(url(hub))
    page.wait_for_timeout(700)
    return ctx, page


def press_until(page, key, text, n=8):
    for _ in range(n):
        if text in (focus_text(page) or ""):
            return True
        page.keyboard.press(key)
    return text in (focus_text(page) or "")


def go_settings(page):
    """the focus to «Настройки» from anywhere on home (the language switch sits right of it)"""
    for _ in range(8):
        fid = page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')")
        if fid == "settings":
            return True
        page.keyboard.press("ArrowLeft" if fid == "lang" else "ArrowDown")
    return page.evaluate("() => TV.focused() && TV.focused().getAttribute('data-id')") == "settings"


def visible(page, sel):
    return page.evaluate("(s) => { const e = TV.current().root.querySelector(s); return !!e && e.getClientRects().length > 0; }", sel)


def text(page, sel):
    """textContent inside the current screen (inner_text would return the CSS-uppercased form)."""
    return page.evaluate("(s) => { const e = TV.current().root.querySelector(s); return e ? e.textContent : ''; }", sel)


def deck_ids(page):
    return page.evaluate("() => { const s = Timeline.debug(); return s.line.map(d => d.id).concat([s.cur.id], s.deck.map(d => d.id)); }")


def play_plan(page, plan):
    for good in plan:
        place(page, good=good)
    page.wait_for_function("() => TV.current().name === 'result'", timeout=20000)
    return page.evaluate("() => TV.current().params")


def start_hub(tmp):
    p = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                          "--state", os.path.join(tmp, "state.json"), "--packs-dir", str(GAME / "packs"),
                          "--data-dir", os.path.join(tmp, "data"), "--no-build"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    raise RuntimeError("hub did not start")


def wait(fn, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(0.05)
    return fn()


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(GAME)], stdout=subprocess.DEVNULL)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        # ------------------------------------------------------------------ season boundaries
        print("season by the TV clock")
        ctx, page = open_tv(browser, OFF_SEASON, "june")
        check(page.evaluate("""() => [[2026,10,30],[2026,11,1],[2026,11,31],[2027,0,1],[2027,0,15],[2027,0,16],[2027,5,1]]
                 .map(a => Timeline.inSeason(new Date(a[0], a[1], a[2], 12)))""") == [False, True, True, True, True, False, False],
              "season = 1 December .. 15 January (30 Nov, 16 Jan and June are out)")
        check(screen(page) == "home" and T("Играть") in focus_text(page), "June, «авто»: home starts on «Играть»")
        check(not visible(page, '[data-id="nyplay"]') and not visible(page, '[data-id="nydecks"]'), "June, «авто»: no festive tiles on home")
        check(page.evaluate("() => Timeline.cats().map(c => c.id).indexOf('newyear')") == -1, "June: the festive hall is not offered (halls / party)")
        sn = page.evaluate(JS_SNOW)
        check(not sn["on"] and not sn.get("shown"), "June: no snow", sn)
        page.keyboard.press("Enter")
        check(screen(page) == "halls" and page.locator(".halls-grid .tv-tile").count() == 8, "June: the halls list has the usual 8 halls")
        page.keyboard.press("Escape")

        print("settings: «Новогодний режим» авто → всегда → выключен → авто")
        check(go_settings(page), "Down -> «Настройки»")
        page.keyboard.press("Enter")
        check(screen(page) == "settings", "settings")
        page.keyboard.press("ArrowDown")
        check(T("Новогодний режим") in focus_text(page) and T("Авто") in focus_text(page), "row «Новогодний режим: Авто»")
        page.keyboard.press("Enter")
        check(T("Всегда") in focus_text(page) and page.evaluate("() => TV.store.get('festive')") == "on", "OK -> «Всегда»")
        look(page, "79-settings-newyear", "settings with the festive rows")
        explore(page, "settings (festive rows)")
        page.keyboard.press("Escape")
        check(screen(page) == "home" and visible(page, '[data-id="nyplay"]'), "«Всегда»: the festive tile shows in June")
        check(T("Новогодний зал", "The festive hall") in text(page, ".tv-eyebrow"), "the eyebrow announces the festive hall")
        check(page.evaluate(JS_SNOW)["on"], "«Всегда»: it snows on home")
        page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowUp")
        if T("Игра дня") in focus_text(page):
            page.keyboard.press("ArrowLeft")
        check(focus_text(page).startswith(T("IИграть")), "Up, Up -> «Играть»", focus_text(page))
        page.keyboard.press("Enter")
        check(screen(page) == "halls" and page.locator('[data-id="hall-newyear"]').count() == 1 and page.locator(".halls-grid .tv-tile").count() == 9, "«Всегда»: 9 halls, the festive one included")
        page.keyboard.press("Escape")
        check(go_settings(page), "back to «Настройки»")
        page.keyboard.press("Enter"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter")
        check(T("Выключен") in focus_text(page) and page.evaluate("() => TV.store.get('festive')") == "off", "OK -> «Выключен»")
        page.keyboard.press("Enter")
        check(T("Авто") in focus_text(page) and page.evaluate("() => TV.store.get('festive')") == "auto", "OK -> back to «Авто»")
        page.keyboard.press("Escape")
        check(not visible(page, '[data-id="nyplay"]'), "«Авто» in June: hidden again")
        ctx.close()

        # «выкл» hides it in season
        ctx, page = open_tv(browser, IN_SEASON, "dec-off")
        page.evaluate("() => TV.store.set('festive', 'off')")
        page.reload(); page.wait_for_timeout(600)
        check(not visible(page, '[data-id="nyplay"]') and T("Играть") in focus_text(page), "December, «выкл»: no festive tile, «Играть» focused")
        check(not page.evaluate(JS_SNOW)["on"], "December, «выкл»: no snow")
        ctx.close()
        for iso, want in (("2027-01-15T20:00:00", True), ("2027-01-16T09:00:00", False), ("2026-12-01T00:30:00", True), ("2026-11-30T23:30:00", False)):
            ctx, page = open_tv(browser, iso, iso)
            check(visible(page, '[data-id="nyplay"]') == want, "«авто» at %s: festive tile %s" % (iso, "shown" if want else "hidden"))
            ctx.close()

        # ------------------------------------------------------------------ in season
        print("in season (20 December)")
        ctx, page = open_tv(browser, IN_SEASON, "dec")
        check(screen(page) == "home" and T("Новогодняя хронология") in focus_text(page), "the festive tile is shown and focused")
        check(page.evaluate("() => Timeline.cats().map(c => c.id).indexOf('newyear')") > 0, "the festive hall is offered")
        page.wait_for_timeout(1500)
        look(page, "70-home-newyear", "home in season")
        explore(page, "home (season)")
        sn = page.evaluate(JS_SNOW)
        check(sn["on"] and sn["shown"] and sn["first"] and sn["flakes"] == 34 and sn["pe"] == "none" and sn["anim"] and sn["nofilter"] and sn["canvases"] == 0,
              "snow: 34 CSS flakes, under the screens, no pointer events, transform animations, no filters, no canvas", sn)
        check(page.evaluate(JS_SNOW_UNDER) == [], "no snowflake is drawn over any tile, button or title on home")
        n = page.evaluate("() => Timeline.nyCount()")
        check(120 <= n <= 180, "the festive hall has %d hand-written events" % n)
        ny = page.evaluate("() => Timeline.pool('newyear').map(d => [d.id, d.y, d.c, d.t + ' ' + (d.d || '')])")
        check(all(c == "newyear" for _, _, c, _ in ny) and len(set(i for i, _, _, _ in ny)) == n, "all items are in the festive category with unique ids")
        years = [y for _, y, _, _ in ny]
        # English pairs films and songs of one year on purpose (decks need them), so allow more repeats there
        check(len(set(years)) >= (n - 20 if EN else n - 5), "almost all years are distinct inside the hall (%d distinct of %d)" % (len(set(years)), n))
        check(not any(str(y) in t for _, y, _, t in ny), "no card text contains its year")
        check(page.evaluate("() => Timeline.pool('all').concat(Timeline.pool('all', true)).filter(d => d.c === 'newyear').length") == 0,
              "festive events never leak into «Всё вместе» or the daily game")
        fit = page.evaluate(JS_FIT_NY)
        check(fit["hand"] == [], "all festive texts fit the card in hand (sizes %s)" % fit["sizes"], fit["hand"][:5])
        check(fit["strip"] == [], "all festive texts fit a card on the line", fit["strip"][:5])
        check(fit["party4"] == [] and fit["party5"] == [], "all festive texts fit the party cards", (fit["party4"] + fit["party5"])[:5])
        decks = page.evaluate("""() => Timeline.nyDecks().map(k => ({ title: k.title, ids: k.ids, years: k.ids.map(id => { const it = Timeline.nyById(id); return it ? it.y : null; }) }))""")
        check(len(decks) == 10, "10 festive decks: %s" % ", ".join(d["title"] for d in decks))
        for i, d in enumerate(decks):
            check(None not in d["years"] and len(d["ids"]) == 11 and len(set(d["years"])) == 11, "deck %d «%s»: 11 cards, 11 distinct years" % (i + 1, d["title"]))

        print("«Новогодние игры»")
        page.keyboard.press("ArrowRight")
        check(T("Новогодние игры") in focus_text(page), "Right -> «Новогодние игры»")
        page.keyboard.press("Enter")
        check(screen(page) == "nydecks" and page.locator(".ny-deck").count() == 10, "a grid of 10 games")
        check(T("Игра 1") in focus_text(page) and T("0 из 10") in text(page, ".tv-header-right"), "focus on game 1, «Пройдено 0 из 10»")
        sn = page.evaluate(JS_SNOW)
        check(sn["on"] and sn["ny"], "festive palette and snow on the games screen")
        page.wait_for_timeout(800)
        look(page, "71-festive-decks", "festive decks")
        explore(page, "festive decks")
        check(page.evaluate(JS_SNOW_UNDER) == [], "no snowflake over the deck tiles")

        page.keyboard.press("Enter")
        st = ready(page)
        ids1 = deck_ids(page)
        check(ids1 == decks[0]["ids"], "game 1 deals exactly its fixed deck in its fixed order")
        check(page.locator(".tv-step").count() == 10 and page.locator(".tl-life").count() == 0, "10 step dots, no lives")
        check(page.inner_text(".tl-cur-kicker").strip().lower() == T("наше кино"), "the hand shows the card's theme")
        check(T("Новогодняя игра 1") in text(page, ".tv-header"), "header names the game")
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()") and T("не сохранится") in page.inner_text(".tv-dialog-text"), "Back asks before abandoning")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "nydecks" and page.evaluate("() => TV.store.get('nyDecks', null)") is None, "abandoned game is not recorded")
        page.keyboard.press("Enter")
        ready(page)
        check(deck_ids(page) == ids1, "game 1 again: identical deck (deterministic)")
        plan = [True, True, False, True, True, True, False, True, True, True]
        for i, good in enumerate(plan):
            place(page, good=good)
            if i == 3:
                ready(page)
                v = visible_neighbours(page)
                check(v["ok"], "festive line: slot centred, neighbours visible", v)
                check(page.evaluate(JS_SNOW)["ny"], "the game uses the festive palette")
                look(page, "72-game-newyear", "festive game")
                check(page.evaluate(JS_SNOW_UNDER) == [], "no snowflake over the hand card, the line cards, the slot or the map years")
                opaque = page.evaluate("""() => { const out = [];
                  document.querySelectorAll('.tl-card, .tl-slot, .tl-cur').forEach(e => { const cs = getComputedStyle(e);
                    if (cs.visibility === 'hidden') return;
                    if (cs.opacity !== '1') out.push(e.className + ' opacity ' + cs.opacity);
                    const bg = cs.backgroundColor; if (/rgba\\(.*, 0?\\.\\d+\\)$/.test(bg) || bg === 'transparent') out.push(e.className + ' bg ' + bg); });
                  return out; }""")
                check(opaque == [], "cards, slot and hand are opaque in the festive look, so the snow behind never shows through", opaque)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=20000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 8 and r["marks"] == plan and r["first"] is True and r["deckBest"] == 8 and r["nyDone"] == 1, "game 1: 8 of 10, first attempt", r)
        check(page.evaluate("() => TV.store.get('nyDecks')['0']") == {"best": 8, "plays": 1}, "best score stored for game 1")
        check("8" in page.inner_text(".res-score") and page.locator(".res-mark.is-ok").count() == 8, "result shows 8 and the marks")
        page.wait_for_timeout(500)
        look(page, "73-result-newyear", "festive result")
        explore(page, "festive result")
        check(page.evaluate(JS_SNOW_UNDER) == [], "no snowflake over the result")
        check(focus_text(page) == T("Игра 2"), "«Игра 2» is the default next step")
        page.keyboard.press("Escape")
        check(screen(page) == "nydecks", "Back from the result -> the games grid")
        t1 = page.inner_text('[data-id="deck-1"]')
        check("✓" in t1 and T("8 из 10") in t1 and T("1 из 10") in text(page, ".tv-header-right"), "tile 1 is marked done with 8 of 10; chip 1 of 10")

        print("persistence")
        page.reload(); page.wait_for_timeout(700)
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "nydecks" and T("8 из 10") in page.inner_text('[data-id="deck-1"]'), "after a reload the games grid still shows 8 of 10")
        check(T("Игра 2") in focus_text(page), "focus goes to the first game not played yet")
        page.keyboard.press("ArrowLeft"); page.keyboard.press("Enter")
        ready(page)
        check(deck_ids(page) == ids1, "game 1 after a reload: identical deck")
        r = play_plan(page, [True, False, False, True, False, False, True, False, False, False])
        check(r["score"] == 3 and r["deckBest"] == 8 and r["first"] is False, "a worse replay keeps the best (8)")
        check(page.evaluate("() => TV.store.get('nyDecks')['0']") == {"best": 8, "plays": 2}, "plays counted, best unchanged")
        check(T("8 из 10") in page.inner_text(".res-note"), "the note says the best is 8")
        page.keyboard.press("Enter")                                   # «Игра 2»
        ready(page)
        check(deck_ids(page) == decks[1]["ids"], "«Игра 2» from the result opens deck 2")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "nydecks", "leaving deck 2 returns to the grid")

        print("game 10, perfect")
        while T("Игра 10") not in focus_text(page):
            page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowRight")
        page.keyboard.press("Enter")
        ready(page)
        check(deck_ids(page) == decks[9]["ids"], "game 10 deals its deck")
        r = play_plan(page, [True] * 10)
        check(r["score"] == 10 and T("Безупречно") in page.inner_text(".res-title"), "10 of 10: «Безупречно»")
        check(page.locator(".res-buttons .tv-btn").count() == 2 and focus_text(page) == T("Ещё раз"), "the last game offers «Ещё раз» and «Все игры» only")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "nydecks" and "★" in page.inner_text('[data-id="deck-10"]') and T("2 из 10") in text(page, ".tv-header-right"), "«Все игры»: tile 10 has a star, chip 2 of 10")
        page.keyboard.press("Escape")

        print("classic game in the festive hall")
        check(screen(page) == "home", "home")
        check(press_until(page, "ArrowLeft", T("Новогодняя хронология")), "focus «Новогодняя хронология»")
        page.keyboard.press("Enter")
        st = ready(page)
        check(screen(page) == "game" and T("Новогодний зал") in text(page, ".tv-header"), "the tile starts a classic game in «Новогодний зал»")
        allc = page.evaluate("() => { const s = Timeline.debug(); return s.deck.concat(s.line, [s.cur]).map(d => [d.c, d.y]); }")
        check(all(c == "newyear" for c, _ in allc) and len(allc) == len(set(y for _, y in allc)) and len(allc) >= (100 if EN else 130), "the deck holds %d festive cards, no two of one year" % len(allc))
        check(page.locator(".tl-life").count() == 3, "three lives")
        place(page); place(page); place(page)
        place(page, good=False); place(page, good=False); place(page, good=False)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=20000)
        r = page.evaluate("() => TV.current().params")
        check(r["score"] == 3 and r["record"] is True and r["cat"] == "newyear", "3 placed, record of the festive hall")
        check(page.evaluate("() => TV.store.get('rec').newyear") == 3, "record stored under «newyear»")
        look(page, "74-result-classic-newyear", "festive classic result")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "halls", "«Другой зал» -> halls")
        check(T("Рекорд: 3") in page.inner_text('[data-id="hall-newyear"]'), "the festive hall tile shows its record")
        look(page, "75-halls-newyear", "halls in season")
        explore(page, "halls (season)")
        check(press_until(page, "ArrowLeft", T("Новогодний зал")), "Left -> the festive hall tile")
        page.keyboard.press("Enter")
        ready(page)
        check(page.evaluate("() => TV.store.get('lastCat')") == "newyear" and T("Новогодний зал") in text(page, ".tv-header"), "picked from the halls list")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(screen(page) == "halls" and T("Новогодний зал") in focus_text(page), "back on the halls, festive hall remembered")
        page.keyboard.press("Escape")

        print("snow switch")
        check(go_settings(page), "«Настройки»")
        page.keyboard.press("Enter")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown")
        check(T("Снег") in focus_text(page) and T("Идёт") in focus_text(page), "row «Снег: Идёт»")
        page.keyboard.press("Enter")
        check(T("Выключен") in focus_text(page) and page.evaluate("() => TV.store.get('snow')") is False, "OK turns the snow off")
        check(not page.evaluate(JS_SNOW)["on"] and not page.evaluate(JS_SNOW)["shown"], "no snow right away")
        page.keyboard.press("Escape")
        check(not page.evaluate(JS_SNOW)["shown"] and visible(page, '[data-id="nyplay"]'), "home: no snow, the festive tile stays")
        page.keyboard.press("ArrowLeft")
        press_until(page, "ArrowRight", T("Новогодние игры"), 3)
        page.keyboard.press("Enter")
        sn = page.evaluate(JS_SNOW)
        check(screen(page) == "nydecks" and sn["ny"] and not sn["shown"], "festive palette without snow")
        page.keyboard.press("Escape")
        go_settings(page)
        page.keyboard.press("Enter"); page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter")
        check(page.evaluate(JS_SNOW)["shown"], "and on again")
        page.keyboard.press("Escape")
        page.keyboard.press("ArrowRight")
        page.keyboard.press("ArrowLeft")
        check(screen(page) == "home", "home")

        print("reset clears festive results")
        go_settings(page)
        page.keyboard.press("Enter")
        check(press_until(page, "ArrowDown", T("Сбросить")), "«Сбросить рекорды»")
        page.keyboard.press("Enter"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('nyDecks', null)") is None, "reset clears the festive games")
        page.keyboard.press("Escape")
        ctx.close()

        other = [u for u in requests if not u.startswith("file://") and not u.startswith(DEAD_HUB)]
        check(other == [], "no network requests except the probes of the (absent) hub", other[:5])

        # ------------------------------------------------------------------ party
        print("party round in the festive hall (hub on %s)" % HUB)
        tmp = tempfile.mkdtemp(prefix="tl-ny-")
        os.makedirs(os.path.join(tmp, "data"))
        hub = start_hub(tmp)
        try:
            ctx, tv = open_tv(browser, IN_SEASON, "tv-party", hub=HUB)
            phone_ctx = browser.new_context(**pw.devices["iPhone 13"])
            phone = phone_ctx.new_page()
            hook(phone, "phone")
            check(wait(lambda: tv.evaluate("() => Timeline.hub.ok") is True), "hub found")
            seen = []
            for key in ("ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown"):
                seen.append(focus_text(tv))
                if T("С телефонами") in seen[-1]:
                    break
                tv.keyboard.press(key)
            check(T("С телефонами") in focus_text(tv), "Right, Right, Down -> «С телефонами»", seen)
            tv.keyboard.press("Enter")
            code = wait(lambda: tv.inner_text(".pt-code").strip() if tv.locator(".pt-code").count() else None)
            check(code and len(code) == 4, "room %s" % code)
            tv.keyboard.press("ArrowRight")
            check(focus_text(tv).startswith(T("Зал:")), "hall button")
            check(press_until(tv, "Enter", T("Новогодний зал"), 10), "OK cycles to «Зал: Новогодний зал»")
            check(tv.evaluate("() => Timeline.party().cat") == "newyear", "party hall = newyear")
            phone.goto("%s/?r=%s" % (HUB, code))
            phone.fill("#name", "Ёлка")
            phone.tap("#go")
            check(wait(lambda: tv.locator(".pt-chip").count() == 1), "a phone joined")
            tv.keyboard.press("ArrowLeft")
            check(focus_text(tv) == T("Начать игру"), "«Начать игру»")
            tv.keyboard.press("Enter")
            check(wait(lambda: tv.evaluate("() => Timeline.party().phase") == "ask"), "round 1 started")
            ps = tv.evaluate("() => JSON.parse(JSON.stringify(Timeline.party()))")
            check(all(i.startswith("nyen-" if EN else "ny-") for i in ps["cur"]["ids"]) and len(ps["cur"]["ids"]) == 4, "4 festive events in the round")
            check(T("Новогодний зал") in text(tv, ".pt-head"), "the TV names the festive hall")
            check(wait(lambda: phone.locator(".row").count() == 4 and phone.locator(".mv.up").count() == 4), "the phone got the events")
            look(tv, "76-party-newyear-ask", "party ask (festive hall)")
            tx = tv.evaluate("""() => { const p = Timeline.party(), out = {};
                p.cur.ids.forEach(id => { const it = Timeline.byId(id); out[id] = it.d && it.t.length < 40 ? it.t + ' — ' + it.d : it.t; }); return out; }""")
            want = [tx[i] for i in ps["cur"]["correct"]]
            for i in range(4):
                rows = phone.locator(".row .lbl").all_inner_texts()
                j = rows.index(want[i])
                while j > i:
                    phone.locator(".row").nth(j).locator(".mv.up").tap()
                    j -= 1
            check(phone.locator(".row .lbl").all_inner_texts() == want, "the phone put them in order")
            phone.locator("#view > .btn.primary").tap()
            check(wait(lambda: tv.evaluate("() => Timeline.party().phase") == "reveal"), "reveal")
            ps = tv.evaluate("() => JSON.parse(JSON.stringify(Timeline.party()))")
            check(list(ps["scores"].values())[0]["score"] == 6, "perfect order: 4 + 2 points")
            tv.wait_for_timeout(700 + 1600 + 4 * 420 + 800)
            look(tv, "77-party-newyear-reveal", "party reveal (festive hall)")
            check(wait(lambda: phone.locator(".result").count() == 1), "the phone shows its result")
            phone.screenshot(path=str(SHOTS / "78-phone-newyear.png"))
            tv.keyboard.press("Escape")
            check(T("Прервать") in tv.inner_text(".tv-dialog-title"), "Back asks")
            tv.keyboard.press("ArrowRight"); tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "home"), "room closed, back home")
            ctx.close(); phone_ctx.close()
        finally:
            hub.terminate()
            try:
                hub.wait(timeout=5)
            except Exception:
                hub.kill()
        browser.close()

    print("")
    if errors:
        print("CONSOLE / PAGE ERRORS:")
        for e in errors:
            print("  " + e)
        sys.exit(1)
    print("ALL PASSED: %d checks, no console errors. Screenshots: %s" % (len(passed), SHOTS))


if __name__ == "__main__":
    main()
