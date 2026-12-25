#!/usr/bin/env python3
"""«Шпион»: everything around the phone game.
  A  hub unreachable at start: clear message, hub-address screen, how-to, settings; no other network traffic
  B  festive mode visibility by date (window.SPY_TODAY) and by the setting, snow on/off, decor never covers controls
  C  a festive game with a real hub (127.0.0.1:8960/8961): New Year set preselected, festive field, festive phone header

    python3 tests/test_ui.py
"""
import os, re, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

DEAD = "http://127.0.0.1:8969"


def page(browser, day, hub, name):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.SPY_TODAY = '%s';" % day)
    p = ctx.new_page(); watch(p, name)
    reqs = []
    p.on("request", lambda r: reqs.append(r.url))
    p.goto("file://" + SRC + "hub=" + hub)
    p.wait_for_timeout(250)
    return ctx, p, reqs


def clean(p, label):
    t, o = small_text(p), overflow(p)
    check(not t and not o, "%s: no text under 28px, nothing outside the stage" % label, (t[:3], o[:3]))
    clip = p.evaluate("""() => { const root = TV.current().root, bad = [];
      const limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
      root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null) return; const r = el.getBoundingClientRect();
        if (r.height && r.bottom > limit + 1) bad.push(el.className + ' ' + Math.round(r.bottom) + '>' + Math.round(limit)); });
      return bad; }""")
    check(not clip, "%s: content does not run into the key hints" % label, clip[:3])


def decor(p):
    return p.evaluate("Spy.decorState()")


def covers_nothing(p):
    return p.evaluate("""() => {
      const bad = [];
      TV.focusables().forEach(e => { const r = e.getBoundingClientRect();
        for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.3, 0.7]) {
          const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
          if (hit && hit.closest('.sp-decor')) bad.push(e.className); } });
      return bad; }""")


def main():
    tmp = tempfile.mkdtemp(prefix="spy-ui-")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        part_lang(browser)
        part_a(browser)
        part_b(browser)
        make_pack(tmp)
        hub = start_hub(tmp)
        try:
            part_c(browser, pw)
        finally:
            stop_hub(hub)
        browser.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


def part_lang(browser):
    """English by default on the first start, the switch on home and in settings, the choice survives a restart."""
    print("\n[L] language")
    base = "file://" + os.path.join(ROOT, "src", "index.html")
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.SPY_TODAY = '2026-07-01';")
    tv = ctx.new_page(); watch(tv, "tv-lang")
    tv.goto(base + "?hub=" + DEAD); tv.wait_for_timeout(300)
    play = lambda: tv.inner_text('[data-id="play"] .tv-tile-title')
    check(tv.evaluate("TV.lang") == "en" and tv.evaluate("document.documentElement.lang") == "en", "first start: English")
    check(play() == "Play" and "SPY" in tv.inner_text(".sp-wordmark"), "first start: the home screen is in English", play())
    check(not re.search("[А-Яа-яЁё]", tv.inner_text(".tv-screen:not([hidden])").replace("Язык", "")), "English home: no Cyrillic text")
    check(tv.evaluate("SPY_DATA.en.locations.length") == tv.evaluate("Spy.data.locations.length") and
          tv.evaluate("/^[ -~’“”]+$/.test(Spy.data.locations[0].name)"), "English game uses the English places")
    check(goto_id(tv, "tv-lang"), "home: the language button is reachable with arrows")
    check("Language: English" in tv.inner_text('[data-id="tv-lang"]'), "home: «Language: English»")
    press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "ru" and tv.evaluate("localStorage.getItem('tv.lang')") == "ru", "OK switches to Russian and saves it")
    check(play() == "Играть" and "Язык: Русский" in tv.inner_text('[data-id="tv-lang"]'), "home redrawn in Russian")
    check(tv.evaluate("Spy.data.locations[0].name") == tv.evaluate("SPY_DATA.locations[0].name"), "Russian game uses the Russian places")
    tv.reload(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "ru" and play() == "Играть", "the choice survives a restart")
    tv.evaluate("TV.go('settings')"); tv.wait_for_timeout(200)
    check(goto_id(tv, "tv-lang"), "settings: the language button is reachable with arrows")
    press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "en" and play() == "Play", "settings: switch back to English")
    tv.goto(base + "?lang=ru&hub=" + DEAD); tv.wait_for_timeout(300)
    check(tv.evaluate("TV.lang") == "ru" and play() == "Играть", "?lang=ru overrides the saved English (debugging)")
    ctx.close()


def part_a(browser):
    print("\n[A] no hub")
    ctx, tv, reqs = page(browser, "2026-06-15", DEAD, "tv-nohub")
    check(wait(lambda: T("недоступен", "unavailable") in hubchip(tv), 6), "home says the hub is unavailable")
    check(wait(lambda: T("Недоступно", "Unavailable") in tv.inner_text('[data-id="play"]')), "«Играть» explains why it is unavailable")
    check(tv.evaluate("Spy.source") == "bundled", "bundled locations are used")
    shot(tv, "80-home-nohub"); clean(tv, "home no hub")
    explore(tv, "home (no hub)")
    press(tv, "Enter")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()"), 6), "OK on «Играть» -> «Хаб не отвечает» dialog")
    check(T("Хаб не отвечает", "The hub is not answering") in tv.inner_text(".tv-dialog"), "dialog title")
    shot(tv, "81-nohub-dialog")
    explore(tv, "no-hub dialog")
    press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "hubaddr"), "«Адрес хаба» opens the address screen")
    explore(tv, "hubaddr")
    for k in "19":
        press(tv, k)
    check(tv.inner_text(".sp-addr-display").endswith("19"), "digits from the remote are typed")
    shot(tv, "82-hubaddr"); clean(tv, "hubaddr")
    press(tv, "Escape"); check(wait(lambda: screen(tv) == "home"), "Back returns home without saving")
    check(goto_id(tv, "howto"), "focus «Как играть»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "howto"), "how-to opens")
    shot(tv, "83-howto"); clean(tv, "howto")
    explore(tv, "howto")
    press(tv, "Enter"); check(wait(lambda: screen(tv) == "home"), "«Понятно» returns home")
    check(goto_id(tv, "settings"), "focus «Настройки»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "settings"), "settings open")
    shot(tv, "84-settings"); clean(tv, "settings")
    explore(tv, "settings")
    check(T("только в праздник", "festive season only") in tv.inner_text('.tv-screen:not([hidden]) [data-id="snow"]'), "out of season the snow switch is disabled")
    press(tv, "Escape")
    other = [u for u in reqs if not (u.startswith("file://") or u.startswith(DEAD))]
    check(not other, "no network requests except to the (dead) hub", other[:3])
    press(tv, "Escape"); tv.wait_for_timeout(200)
    check(tv.evaluate("TV.dialogOpen()") and any(w in tv.inner_text(".tv-dialog") for w in ("Выйти", "Exit", "Quit")), "Back at home asks to exit")
    ctx.close()


def part_b(browser):
    print("\n[B] festive mode by date and setting")
    for day, want in [("2026-11-30", False), ("2026-12-01", True), ("2026-12-24", True), ("2027-01-15", True), ("2027-01-16", False)]:
        ctx, tv, _ = page(browser, day, DEAD, "tv-" + day)
        vis = not tv.evaluate("document.querySelector('[data-id=fest]').hidden")
        check(vis == want, "%s: «Новогодний шпион» %s" % (day, "visible" if want else "hidden"))
        d = decor(tv)
        check(d["fest"] == want and d["snow"] == want, "%s: festive look and snow %s" % (day, "on" if want else "off"), d)
        if day == "2026-12-24":
            check(d["flakes"] == 40, "40 snowflakes (a few dozen)", d)
            check(tv.evaluate("getComputedStyle(document.querySelector('.sp-decor')).pointerEvents") == "none", "decor ignores the pointer")
            css = open(os.path.join(ROOT, "src", "game.css"), encoding="utf-8").read()
            anim = " ".join(re.findall(r"@keyframes sp-snow-\d \{.*", css))
            check("transform" in anim and not re.search(r"\b(top|left|margin)\s*:", anim), "snow keyframes move by transform only")
            check(tv.evaluate("document.querySelectorAll('canvas').length") == 0, "no canvas")
            check(not covers_nothing(tv), "snow never covers a control")
            shot(tv, "90-home-festive"); clean(tv, "festive home")
            explore(tv, "festive home")
            check(goto_id(tv, "settings"), "focus settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings")
            check(goto_id(tv, "snow"), "focus «Снег»"); press(tv, "Enter")
            check(not decor(tv)["snow"] and decor(tv)["fest"], "«Снег» off: no snow, still festive")
            shot(tv, "91-settings-festive-nosnow"); clean(tv, "festive settings")
            press(tv, "Enter"); check(decor(tv)["snow"], "«Снег» on again")
            check(goto_id(tv, "fest"), "focus «Новогодний режим»")
            press(tv, "Enter"); check(T("всегда", "always") in tv.inner_text('.tv-screen:not([hidden]) [data-id="fest"]'), "auto -> всегда")
            press(tv, "Enter"); check(T("выключен", "off") in tv.inner_text('.tv-screen:not([hidden]) [data-id="fest"]'), "всегда -> выключен")
            check(not decor(tv)["fest"], "off: no festive look even on 24 December")
            press(tv, "Escape"); wait(lambda: screen(tv) == "home")
            check(tv.evaluate("document.querySelector('[data-id=fest]').hidden"), "off: no festive tile on 24 December")
            goto_id(tv, "settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings")
            goto_id(tv, "fest"); press(tv, "Enter")
            check(T("авто", "auto") in tv.inner_text('.tv-screen:not([hidden]) [data-id="fest"]'), "back to auto")
        ctx.close()
    ctx, tv, _ = page(browser, "2026-07-01", DEAD, "tv-july")
    goto_id(tv, "settings"); press(tv, "Enter"); wait(lambda: screen(tv) == "settings")
    goto_id(tv, "fest"); press(tv, "Enter")
    press(tv, "Escape"); wait(lambda: screen(tv) == "home")
    check(not tv.evaluate("document.querySelector('[data-id=fest]').hidden") and decor(tv)["fest"], "«всегда»: festive tile and look in July")
    tv.reload(); tv.wait_for_timeout(300)
    check(not tv.evaluate("document.querySelector('[data-id=fest]').hidden"), "the setting survives a restart")
    ctx.close()


def part_c(browser, pw):
    print("\n[C] a festive game")
    ctx, tv, _ = page(browser, "2026-12-28", HUB, "tv-fest")
    check(wait(lambda: T("на связи", "connected") in hubchip(tv)), "hub on")
    check(goto_id(tv, "fest"), "focus «Новогодний шпион»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "festive lobby opens")
    check(T("Новогодний шпион", "Christmas Spy") in tv.inner_text(".tv-screen:not([hidden]) .tv-header"), "lobby header says «Новогодний шпион»")
    check(tv.inner_text(".sp-optcard-sets").strip() == T("Новогодний", "Christmas"), "the New Year set is preselected", tv.inner_text(".sp-optcard-sets"))
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".sp-code").strip()))
    iphone = pw.devices["iPhone 13"]
    phones = []
    for n in ["Мама", "Папа", "Адам"]:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n)
        p.goto("%s/?r=%s&l=%s" % (HUB, code, LANG)); p.fill("#name", n); p.tap("#go"); phones.append(p)
    check(wait(lambda: tv.locator(".sp-player").count() == 3), "three players")
    shot(tv, "92-lobby-festive", 600); clean(tv, "festive lobby")
    goto_id(tv, "options"); press(tv, "Enter"); wait(lambda: screen(tv) == "options")
    goto_id(tv, "sets"); press(tv, "Enter"); wait(lambda: screen(tv) == "sets")
    check(tv.locator(".sp-set").count() == 5, "in season: 5 sets offered incl. the New Year one")
    shot(tv, "93-sets-festive"); clean(tv, "festive sets")
    explore(tv, "festive sets")
    press(tv, "Escape"); wait(lambda: screen(tv) == "options"); press(tv, "Escape"); wait(lambda: screen(tv) == "lobby")
    goto_id(tv, "start"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "round"), "festive round starts")
    R = tv.evaluate("Spy.party.state().R")
    sets = set(tv.evaluate("Spy.party.state().R.field.map(id => Spy.byId[id].set)"))
    check(sets == {"newyear"} and len(R["field"]) == 16, "the field is the 16 New Year places", (sets, len(R["field"])))
    check(decor(tv)["fest"] and decor(tv)["snow"], "festive look and snow in the festive round")
    check(not covers_nothing(tv), "snow does not cover round controls")
    shot(tv, "94-round-festive", 600); clean(tv, "festive round")
    p = phones[0]
    wait(lambda: p.locator(".opts .btn").count() == 3)
    check(T("Новогодний шпион", "Christmas Spy") in p.inner_text("body"), "phone header: «Новогодний шпион»")
    p.locator(".opts .btn").first.tap()
    wait(lambda: p.locator(".word").count() == 1)
    shot(p, "p20-card-festive")
    # finish quickly: the spy names a place
    g = tv.evaluate("Spy.party.state()")
    spy = [i for i, n in enumerate(["Мама", "Папа", "Адам"]) if [k for k, v in g["players"].items() if v["name"] == n][0] in g["R"]["spies"]][0]
    sp = phones[spy]
    if sp is p:
        p.locator(".actions .btn").first.tap()
    wait(lambda: sp.locator(".opts .btn").count() == 3)
    sp.locator(".opts .btn").nth(2).tap()
    wait(lambda: sp.locator(".opts .btn").count() >= 7)
    sp.locator(".opts .btn").first.tap()
    wait(lambda: sp.locator(".opts .btn").count() == 2)
    sp.locator(".opts .btn").first.tap()
    check(wait(lambda: screen(tv) == "reveal", 10), "festive reveal")
    shot(tv, "95-reveal-festive", 1900); clean(tv, "festive reveal")
    press(tv, "Enter"); wait(lambda: screen(tv) == "scores")
    shot(tv, "96-scores-festive", 800); clean(tv, "festive scores")
    ctx.close()


if __name__ == "__main__":
    main()
