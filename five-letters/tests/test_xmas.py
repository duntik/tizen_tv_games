#!/usr/bin/env python3
"""New Year mode of «5 букв»: season window, setting, a won and a lost festive game, snow toggle.

    python3 tests/test_xmas.py
"""
import datetime
import re
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import ROOT, focus_id, screen, shot, type_word  # noqa: E402

KIT = ROOT.parent / "kit"
passed = []
errors = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


def new_page(browser, when):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.clock.set_fixed_time(when)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((ROOT / "src" / "index.html").as_uri())
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_timeout(500)
    return ctx, page


def store(page, key):
    return page.evaluate("(k) => JSON.parse(localStorage.getItem('tv.five-letters.' + k))", key)


def has_tile(page):
    return page.evaluate("() => !!TV.current().root.querySelector('[data-id=\"xmas\"]')")


def snow_on(page):
    return page.evaluate("() => !!document.querySelector('.tv-stage > .fl-snow')")


def open_settings(page):
    for _ in range(6):
        if focus_id(page) == "settings":
            break
        page.keyboard.press("ArrowDown")
    if focus_id(page) != "settings":
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"settings\"]'))")
    check(focus_id(page) == "settings", "home: settings tile reachable")
    page.keyboard.press("Enter")
    check(screen(page) == "settings", "settings open")


def settings_row(page, rid):
    for _ in range(8):
        if focus_id(page) == rid:
            return
        page.keyboard.press("ArrowDown")
    raise AssertionError("row not reachable: " + rid)


def small_text(page):
    return page.evaluate("""() => {
      const bad = [];
      TV.current().root.querySelectorAll('*').forEach(el => {
        if (!el.childNodes.length) return;
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (!own) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 28) bad.push(el.className + ':' + fs + ':' + el.textContent.trim().slice(0, 20));
      });
      return bad;
    }""")


DEC = datetime.datetime(2026, 12, 24, 18, 0, 0)
JAN15 = datetime.datetime(2027, 1, 15, 12, 0, 0)
JAN16 = datetime.datetime(2027, 1, 16, 12, 0, 0)
FEB = datetime.datetime(2027, 2, 10, 12, 0, 0)


def main():
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        print("== word list")
        ctx, page = new_page(browser, DEC)
        words = page.evaluate("() => FiveLetters.xmas")
        check(len(words) >= 45, "at least 45 New Year words (%d)" % len(words))
        check(len(set(words)) == len(words), "no duplicates")
        check(all(re.fullmatch("[а-яё]{5}", w) for w in words), "all words are five Russian letters")
        check(page.evaluate("(ws) => ws.every(FiveLetters.isValid)", words), "every New Year word is accepted as a guess")
        notes = page.evaluate("() => FIVE_XMAS.notes")
        check(all(notes.get(w) for w in words), "every word has a note")

        print("== season window (setting «авто»)")
        check(has_tile(page), "24 December: festive tile shown")
        check(snow_on(page), "24 December: snow on the home screen")
        shot(page, "70-home-newyear")
        check(not small_text(page), "home (festive): no text under 28 px %s" % small_text(page))
        ctx.close()
        for when, want, label in ((JAN15, True, "15 January"), (JAN16, False, "16 January"), (FEB, False, "February")):
            ctx, page = new_page(browser, when)
            check(has_tile(page) == want, "%s: festive tile %s" % (label, "shown" if want else "hidden"))
            check(snow_on(page) == want, "%s: snow %s" % (label, "on" if want else "off"))
            ctx.close()

        print("== setting «всегда» / «выкл»")
        ctx, page = new_page(browser, FEB)
        open_settings(page)
        settings_row(page, "season")
        page.keyboard.press("Enter")
        check(store(page, "settings")["season"] == "on", "season setting → «всегда»")
        shot(page, "71-settings-newyear")
        page.keyboard.press("Escape")
        check(screen(page) == "home" and has_tile(page), "February + «всегда»: tile appears on the home screen")
        open_settings(page)
        settings_row(page, "season")
        page.keyboard.press("Enter")
        check(store(page, "settings")["season"] == "off", "season setting → «выкл»")
        page.keyboard.press("Escape")
        check(not has_tile(page) and not snow_on(page), "«выкл»: tile and snow gone")
        ctx.close()

        ctx, page = new_page(browser, DEC)
        open_settings(page)
        settings_row(page, "snow")
        page.keyboard.press("Enter")
        check(store(page, "settings")["snow"] is False and not snow_on(page), "snow can be switched off")
        page.keyboard.press("Escape")
        check(has_tile(page) and not snow_on(page), "tile stays, snow stays off")
        open_settings(page)
        settings_row(page, "snow")
        page.keyboard.press("Enter")
        page.keyboard.press("Escape")
        check(snow_on(page), "snow back on")

        print("== a won festive game")
        page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowUp"); page.keyboard.press("ArrowUp")
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"xmas\"]'))")
        check(focus_id(page) == "xmas", "focus on the festive tile")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "festive game opens")
        sub = page.evaluate("() => TV.current().root.querySelector('.tv-title-sub').textContent")
        check(sub == "Новогоднее слово", "title says «Новогоднее слово» (%s)" % sub)
        g = store(page, "xmas")
        answer = g["answer"]
        check(answer in words, "answer comes from the New Year list (%s)" % answer)
        check(page.evaluate("() => document.documentElement.classList.contains('fl-xmas')"), "festive colours in the game")
        wrong = [w for w in words if w != answer][:1][0]
        type_word(page, wrong)
        page.wait_for_timeout(1800)
        shot(page, "72-game-newyear")
        check(not small_text(page), "game (festive): no text under 28 px")
        type_word(page, answer)
        page.wait_for_function("() => TV.current().name === 'result'", timeout=8000)
        note = page.evaluate("() => (TV.current().root.querySelector('.fl-xmas-note') || {}).textContent")
        check(note == notes[answer], "result shows the word's note")
        shot(page, "73-result-newyear")
        check(not small_text(page), "result (festive): no text under 28 px")
        check(store(page, "stats")["xmas"]["wins"] == 1, "festive win counted in its own stats")
        check(store(page, "stats")["free"]["played"] == 0, "free play stats untouched")
        check(focus_id(page) == "again", "«Ещё новогоднее» focused")
        page.keyboard.press("Enter")
        second = store(page, "xmas")["answer"]
        check(screen(page) == "game" and second != answer and second in words, "next festive word is a new one")

        print("== give up, stats tab, no repeats")
        type_word(page, wrong if wrong != second else answer)
        page.wait_for_timeout(1800)
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()"), "leaving asks first")
        labels = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.tv-dialog .tv-btn'), b => b.textContent)")
        check("Сдаться" in labels, "festive game can be given up (%s)" % labels)
        idx = labels.index("Сдаться")
        for _ in range(idx):
            page.keyboard.press("ArrowRight")
        page.keyboard.press("Enter")
        page.wait_for_function("() => TV.current().name === 'result'", timeout=8000)
        check(store(page, "stats")["xmas"]["played"] == 2, "give-up counted as a festive loss")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "back home")
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"stats\"]'))")
        page.keyboard.press("Enter")
        tabs = page.evaluate("() => Array.prototype.map.call(TV.current().root.querySelectorAll('.fl-tab'), b => b.textContent)")
        check("Новогодний" in tabs, "stats has a «Новогодний» tab (%s)" % tabs)
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"tab-xmas\"]'))")
        shot(page, "74-stats-newyear")
        page.keyboard.press("Escape")
        seen = set([answer, second])
        for _ in range(len(words) - 2):
            seen.add(page.evaluate("() => { var l = JSON.parse(localStorage.getItem('tv.five-letters.xmas-left')); return l[0]; }"))
            page.evaluate("""() => { var l = JSON.parse(localStorage.getItem('tv.five-letters.xmas-left'));
                                     l.shift(); localStorage.setItem('tv.five-letters.xmas-left', JSON.stringify(l)); }""")
        check(len(seen) == len(words), "the queue holds every word once before repeating")
        ctx.close()

        print("== reload keeps the festive game")
        ctx, page = new_page(browser, DEC)
        page.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"xmas\"]'))")
        page.keyboard.press("Enter")
        a1 = store(page, "xmas")["answer"]
        type_word(page, [w for w in words if w != a1][0])
        page.wait_for_timeout(1800)
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        page.wait_for_timeout(500)
        sub = page.evaluate("() => TV.current().root.querySelector('[data-id=\"xmas\"] .tv-tile-sub').textContent")
        check(sub.startswith("Продолжить"), "home offers to continue the festive game (%s)" % sub)
        ctx.close()

        browser.close()
    check(not errors, "no console errors %s" % errors[:3])
    print("\nALL %d CHECKS PASSED" % len(passed))


if __name__ == "__main__":
    main()
