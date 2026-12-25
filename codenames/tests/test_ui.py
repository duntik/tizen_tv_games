#!/usr/bin/env python3
"""«Кодовые имена» UI without phones + festive mode + the kids and festive boards.

  A  hub unreachable: phone mode explained, hub address screen, how-to, settings, only /health + /packs requests
  B  festive mode by the (pinned) date: tile 1 Dec – 15 Jan, settings auto / always / off, snow toggle,
     snow layer behind everything, tile and set texts without examples
  C  with a hub: a festive game (festive words on the board, «Ловушка», snow) and a kids game (kids words only)

    python3 tests/test_ui.py
"""
import os, re, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

NOHUB = "http://127.0.0.1:8969"
TMP = tempfile.mkdtemp(prefix="cn-ui-")


def layout(page, name):
    o, t = overflow(page), small_text(page)
    check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))


def open_tv(browser, today, hub=NOHUB, store=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.CN_TODAY = '%s';" % today)
    if store:
        ctx.add_init_script("localStorage.setItem('tv.codenames.cfg', %r);" % store)
    page = ctx.new_page()
    reqs = []
    page.on("request", lambda r: reqs.append(r.url))
    watch(page, "tv:" + today)
    page.goto("file://" + SRC + "hub=" + hub)
    page.wait_for_timeout(300)
    return ctx, page, reqs


def part_lang(browser):
    """English by default on the first start, the switch on home and in settings, the choice survives a restart."""
    print("\n[L] language")
    base = "file://" + os.path.join(ROOT, "src", "index.html")
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.CN_TODAY = '2026-07-01';")
    tv = ctx.new_page(); watch(tv, "tv-lang")
    tv.goto(base + "?hub=" + NOHUB); tv.wait_for_timeout(300)
    play = lambda: tv.inner_text('[data-id="play"] .tv-tile-title')
    check(tv.evaluate("TV.lang") == "en" and tv.evaluate("document.documentElement.lang") == "en", "first start: English")
    check(play() == "Play", "first start: the home screen is in English", play())
    check(not re.search("[А-Яа-яЁё]", tv.inner_text(".tv-screen:not([hidden])").replace("Язык", "")), "English home: no Cyrillic text")
    check(tv.evaluate("CN.words('classic').length >= 400 && CN.words('classic').every(w => /^[A-Za-z -]+$/.test(w))"), "English game: English words (400+)")
    check(goto_id(tv, "tv-lang"), "home: the language button is reachable with arrows")
    press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "ru" and tv.evaluate("localStorage.getItem('tv.lang')") == "ru", "OK switches to Russian and saves it")
    check(play() == "Играть" and tv.evaluate("CN.words('classic').indexOf('ключ') >= 0"), "home and words in Russian")
    tv.reload(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "ru" and play() == "Играть", "the choice survives a restart")
    tv.evaluate("TV.go('settings')"); tv.wait_for_timeout(200)
    check(goto_id(tv, "tv-lang"), "settings: the language button is reachable with arrows")
    press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(400)
    check(tv.evaluate("TV.lang") == "en" and play() == "Play", "settings: switch back to English")
    tv.goto(base + "?lang=ru&hub=" + NOHUB); tv.wait_for_timeout(300)
    check(tv.evaluate("TV.lang") == "ru" and play() == "Играть", "?lang=ru overrides the saved English (debugging)")
    ctx.close()


def part_a(browser):
    print("\n[A] no hub")
    ctx, tv, reqs = open_tv(browser, "2026-06-15")
    check(wait(lambda: T("недоступен", "unavailable") in hubchip(tv), 6), "home: hub reported unavailable", hubchip(tv))
    check(wait(lambda: T("Недоступно", "Unavailable") in tv.inner_text("[data-id=play] .tv-tile-sub")), "«Играть» explains why it is unavailable")
    check(tv.evaluate("CN.source") == "bundled", "bundled word lists in use")
    shot(tv, "30-home-nohub", 700); layout(tv, "home (no hub)")
    press(tv, "Enter")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()"), 6), "OK on «Играть» opens the «Хаб не отвечает» dialog")
    shot(tv, "31-nohub-dialog")
    explore(tv, "no-hub dialog")
    goto_text(tv, T("Адрес хаба", "Hub address"))
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "hubaddr"), "«Адрес хаба» opens the address screen")
    for k in "192":
        tv.keyboard.press(k)
    check("192" in tv.inner_text(".cn-addr-display"), "digits from the remote are typed", tv.inner_text(".cn-addr-display"))
    shot(tv, "32-hubaddr"); layout(tv, "hub address")
    explore(tv, "hub address")
    press(tv, "Escape")
    check(wait(lambda: screen(tv) == "home"), "Back returns home")
    check(goto_id(tv, "howto"), "focus «Как играть»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "howto"), "how-to screen")
    shot(tv, "33-howto"); layout(tv, "how-to")
    explore(tv, "how-to")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "home"), "«Понятно» returns home")
    check(goto_id(tv, "settings"), "focus «Настройки»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "settings"), "settings screen")
    shot(tv, "34-settings"); layout(tv, "settings")
    explore(tv, "settings")
    snd = tv.evaluate("TV.sound()")
    goto_id(tv, "sound"); press(tv, "Enter")
    check(tv.evaluate("TV.sound()") != snd, "sound toggles")
    press(tv, "Enter")
    press(tv, "Escape")
    bad = [u for u in reqs if not u.startswith("file://") and not re.search(r"/(health|packs/codenames_words\.json)", u)]
    check(not bad, "without a hub only /health and /packs are requested", bad[:5])
    press(tv, "Escape")
    check(wait(lambda: tv.evaluate("TV.dialogOpen()")), "Back on home asks to exit")
    press(tv, "Escape")
    ctx.close()


def part_b(browser):
    print("\n[B] festive mode by date")
    ctx, tv, _ = open_tv(browser, "2026-12-20")
    check(wait(lambda: not tv.evaluate("document.querySelector('[data-id=fest]').hidden")), "20 Dec: festive tile shown")
    sub = tv.inner_text("[data-id=fest] .tv-tile-sub")
    check(sub == T("Праздничные слова — сюрприз", "Festive words — a surprise"), "festive tile text has no examples", sub)
    st = tv.evaluate("CN.decorState()")
    check(st["fest"] and st["snow"] and 20 <= st["flakes"] <= 60, "festive look + snow on the menu", st)
    z = tv.evaluate("""() => { const d = document.querySelector('.cn-decor'), s = document.querySelector('.tv-stage');
        return {first: s.firstElementChild === d, pe: getComputedStyle(d).pointerEvents}; }""")
    check(z["first"] and z["pe"] == "none", "snow layer is behind the screens and ignores input", z)
    hit = tv.evaluate("""() => { const t = document.querySelector('[data-id=play]').getBoundingClientRect();
        const e = document.elementFromPoint(t.left + 30, t.top + 30); return !!e.closest('[data-id=play]'); }""")
    check(hit, "snow never covers a control")
    shot(tv, "40-home-festive", 900); layout(tv, "festive home")
    explore(tv, "festive home")
    goto_id(tv, "settings"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "settings"), "settings")
    check(T("праздничный набор-сюрприз", "festive surprise set") in tv.inner_text(".cn-settings-side"), "settings mention the festive set without examples")
    goto_id(tv, "snow"); press(tv, "Enter")
    check(not tv.evaluate("CN.decorState()")["snow"], "«Снег» off hides the snow")
    shot(tv, "41-settings-festive"); layout(tv, "festive settings")
    press(tv, "Enter")
    check(tv.evaluate("CN.decorState()")["snow"], "«Снег» on again")
    goto_id(tv, "fest"); press(tv, "Enter")
    check(tv.evaluate("CN.cfg.fest") == "on", "festive mode: auto -> always")
    press(tv, "Enter")
    check(tv.evaluate("CN.cfg.fest") == "off" and not tv.evaluate("CN.decorState()")["fest"], "festive mode: always -> off, decor gone")
    press(tv, "Escape")
    check(wait(lambda: screen(tv) == "home") and tv.evaluate("document.querySelector('[data-id=fest]').hidden"), "off: no festive tile on 20 Dec")
    ctx.close()
    for day, want in [("2026-11-30", False), ("2026-12-01", True), ("2027-01-15", True), ("2027-01-16", False)]:
        ctx, tv, _ = open_tv(browser, day)
        vis = wait(lambda: not tv.evaluate("document.querySelector('[data-id=fest]').hidden"), 1.5)
        check(bool(vis) == want, "%s: festive tile %s" % (day, "shown" if want else "hidden"))
        ctx.close()
    ctx, tv, _ = open_tv(browser, "2026-06-15", store='{"fest":"on"}')
    check(wait(lambda: not tv.evaluate("document.querySelector('[data-id=fest]').hidden")), "«всегда»: festive tile in June")
    ctx.close()


def part_c(browser, pw):
    print("\n[C] festive and kids boards with a hub")
    make_pack(TMP)
    hub = start_hub(TMP)
    try:
        ctx, tv, _ = open_tv(browser, "2026-12-24", hub=HUB)
        check(wait(lambda: T("на связи", "connected") in hubchip(tv)), "hub found")
        check(goto_id(tv, "fest"), "focus the festive tile"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "lobby"), "festive lobby")
        code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".cn-code").strip()))
        iphone = pw.devices["iPhone 13"]
        phones = {}
        for n in ["Мама", "Папа", "Адам", "Бабушка"]:
            p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n)
            p.goto("%s/?r=%s&l=%s" % (HUB, code, LANG)); p.fill("#name", n); p.tap("#go")
            phones[n] = p
        check(wait(lambda: tv.locator(".cn-player").count() == 4), "four players")
        check(goto_id(tv, "random"), "focus «Случайные команды»"); press(tv, "Enter")
        g = tv.evaluate("CN.party.state()")
        teams = [p["team"] for p in g["players"].values()]
        check(teams.count("r") == 2 and teams.count("b") == 2 and g["caps"]["r"] and g["caps"]["b"], "random teams 2 + 2 with captains")
        shot(tv, "42-lobby-festive", 600); layout(tv, "festive lobby")
        check(goto_id(tv, "options"), "options"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "options"), "festive options")
        check(T("сюрприз", "surprise") in tv.inner_text(".cn-side") or T("Праздничный набор", "festive set") in tv.inner_text(".cn-side"), "festive words option explained without examples", tv.inner_text(".cn-side"))
        shot(tv, "43-options-festive"); layout(tv, "festive options")
        press(tv, "Escape")
        check(goto_id(tv, "start"), "start"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "game"), "festive game starts")
        R = tv.evaluate("CN.party.state().R")
        fest = set(tv.evaluate("CN.words('newyear')"))
        n = sum(1 for w in R["words"] if w in fest)
        check(14 <= n <= 25, "festive board: %d festive words" % n)
        check(R["variant"] == "fest", "variant fest")
        check(tv.evaluate("CN.decorState()")["snow"], "snow in the festive game")
        g = tv.evaluate("CN.party.state()")
        cap = g["players"][g["caps"][R["turn"]]]["name"]
        other = [p["name"] for i, p in g["players"].items() if p["team"] == R["turn"] and i != g["caps"][R["turn"]]][0]
        check(wait(lambda: T("Ловушка", "Trap") in phones[cap].inner_text("#view")), "festive key calls the black card «Ловушка»")
        shot(tv, "44-game-festive", 900); layout(tv, "festive game")
        fit = tv.evaluate("""() => Array.from(document.querySelectorAll('.cn-game-screen .cn-card-word')).filter(w => w.scrollWidth > w.parentNode.clientWidth + 1).map(w => w.textContent)""")
        check(not fit, "festive board: every word fits", fit)
        shot(phones[cap], "p40-captain-festive")
        shot(phones[other], "p41-guesser-festive")
        # close the room, then a kids game
        press(tv, "Escape"); tv.wait_for_timeout(200)
        goto_text(tv, T("Команды и капитаны", "Teams and captains"))
        press(tv, "Enter")
        check(wait(lambda: screen(tv) == "lobby"), "back to the lobby")
        tv.evaluate("CN.party.flow.abort()")
        press(tv, "Escape")
        check(wait(lambda: screen(tv) == "result"), "Back in the lobby with a finished round goes to the result")
        goto_id(tv, "lobby"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "lobby"), "lobby")
        press(tv, "Escape")
        goto_text(tv, T("Закрыть и выйти", "Close and exit"))
        press(tv, "Enter")
        check(wait(lambda: screen(tv) == "home"), "room closed")
        tv.evaluate("CN.cfg.set = 'kids'; CN.saveCfg()")
        goto_id(tv, "play"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "lobby"), "normal lobby")
        code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".cn-code").strip()))
        for n, p in phones.items():
            p.goto("%s/?r=%s&l=%s" % (HUB, code, LANG)); p.fill("#name", n); p.tap("#go")
        check(wait(lambda: tv.locator(".cn-player").count() == 4), "four players again")
        goto_id(tv, "random"); press(tv, "Enter")
        goto_id(tv, "start"); press(tv, "Enter")
        check(wait(lambda: screen(tv) == "game"), "kids game starts")
        R = tv.evaluate("CN.party.state().R")
        kids = set(tv.evaluate("CN.words('kids')"))
        check(all(w in kids for w in R["words"]), "kids board: only kids words")
        check(not tv.evaluate("CN.decorState()")["fest"], "no festive decor in a normal game (even in season)")
        shot(tv, "45-game-kids", 900); layout(tv, "kids game")
        g = tv.evaluate("CN.party.state()")
        cap = g["players"][g["caps"][R["turn"]]]["name"]
        check(wait(lambda: T("Ловушка", "Trap") in phones[cap].inner_text("#view")), "kids key calls the black card «Ловушка»")
        ctx.close()
    finally:
        stop_hub(hub)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        part_lang(browser)
        part_a(browser)
        part_b(browser)
        part_c(browser, pw)
        browser.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
