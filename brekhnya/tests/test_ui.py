#!/usr/bin/env python3
"""«Брехня» without a hub, keyboard only: home, «Как играть», settings, hub address, «Газета дня» (daily, determinism,
record and streak across reloads), Back/abandon flows, the festive mode by date and by setting, focus walks,
no text under 28 px, no console errors, no network requests except the hub probes.

    python3 tests/test_ui.py
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

DEAD_HUB = "http://127.0.0.1:8899"       # nothing listens here: "hub unreachable"


def open_page(browser, day, storage=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, storage_state=storage)
    ctx.add_init_script("window.BREK_TODAY = (function(){ try { return localStorage.getItem('__today'); } catch (e) { return null; } })() || '%s';" % day)
    page = ctx.new_page()
    watch(page, "tv:" + day)
    reqs = []
    page.on("request", lambda r: reqs.append(r.url))
    page.goto("file://" + SRC + "?" + LANGQ + "hub=" + DEAD_HUB)
    wait(lambda: page.evaluate("TV.current() && TV.current().name") == "home")
    return ctx, page, reqs


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        # ------------------------------------------------------------------ summer, no hub
        print("\n[1] home without a hub (July)")
        ctx, page, reqs = open_page(browser, "2026-07-10")
        check(wait(lambda: T("недоступен", "unavailable") in hubchip(page)), "home: hub reported unavailable")
        check(page.evaluate("TV.current().root.querySelector('.bn-festcard').hidden"), "no festive card in July")
        check(not page.evaluate("Brek.decorState().fest"), "no festive decor in July")
        check(fid(page) == "play", "focus starts on «Играть с телефонами»")
        tvshot(page, "01-home-no-hub")
        explore(page, "home (July)")
        press(page, "Enter")
        check(wait(lambda: page.evaluate("TV.dialogOpen()")), "phone mode without a hub explains itself")
        tvshot(page, "02-home-hub-dialog")
        press(page, "Escape")
        check(not page.evaluate("TV.dialogOpen()") and screen(page) == "home", "Back closes the dialog")
        press(page, "Escape")
        check(page.evaluate("TV.dialogOpen()"), "Back at home asks to exit")
        tvshot(page, "03-exit-dialog")
        press(page, "Escape")
        # how to play
        goto_id(page, "howto"); press(page, "Enter")
        check(wait(lambda: screen(page) == "howto"), "«Как играть» opens")
        tvshot(page, "04-howto")
        explore(page, "howto")
        press(page, "Enter")
        check(wait(lambda: screen(page) == "home"), "«Понятно» returns home")
        # settings
        goto_id(page, "settings"); press(page, "Enter")
        check(wait(lambda: screen(page) == "settings"), "settings open")
        tvshot(page, "05-settings")
        explore(page, "settings")
        check(page.evaluate("TV.current().root.querySelector('[data-id=snow]').hasAttribute('data-disabled')"), "«Снег» disabled out of season")
        goto_id(page, "sound"); press(page, "Enter")
        check(page.evaluate("TV.sound()") is False, "sound toggles off")
        press(page, "Enter")
        goto_id(page, "fest"); press(page, "Enter")
        check(page.evaluate("Brek.cfg.fest") == "on", "festive mode: auto -> always")
        check(page.evaluate("Brek.decorState().fest && Brek.decorState().snow"), "festive mode «всегда» shows the decor in July")
        tvshot(page, "06-settings-fest-on")
        press(page, "Enter"); press(page, "Enter")
        check(page.evaluate("Brek.cfg.fest") == "auto", "-> off -> auto")
        goto_id(page, "addr"); press(page, "Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address screen")
        explore(page, "hub address")
        # clear with ⌫
        goto_id(page, "k⌫")
        for _ in range(22):
            press(page, "Enter", pause=10)
        for ch in "10.0.0":
            page.keyboard.press(ch if ch != "." else "Period")
        check(page.evaluate("TV.current().root.querySelector('.bn-addr-display').textContent") == "1000", "digits from the remote are typed (period only via the pad)")
        goto_id(page, "k.")
        press(page, "Enter")
        tvshot(page, "07-hub-address-invalid")
        goto_id(page, "save"); press(page, "Enter")
        check(screen(page) == "hubaddr", "an invalid address is refused")
        goto_id(page, "def"); press(page, "Enter"); goto_id(page, "save"); press(page, "Enter")
        check(wait(lambda: screen(page) == "settings"), "the default address saves")
        page.evaluate("Party.configure({url: '%s'})" % DEAD_HUB)
        press(page, "Escape")
        check(wait(lambda: screen(page) == "home"), "back home")
        page.wait_for_timeout(1500)

        # ------------------------------------------------------------------ Газета дня
        print("\n[2] «Газета дня» (one remote)")
        goto_id(page, "paper"); press(page, "Enter")
        check(wait(lambda: screen(page) == "paper"), "daily paper opens")
        ids1 = page.evaluate("Brek.paper.build('daily').map(function(q){return q.id + ':' + q.options.join('|');})")
        ids2 = page.evaluate("Brek.paper.build('daily').map(function(q){return q.id + ':' + q.options.join('|');})")
        check(ids1 == ids2 and len(ids1) == 8, "the daily issue is deterministic (same questions, same order of answers)")
        other = page.evaluate("(function(){ window.BREK_TODAY = '2026-07-11'; var x = Brek.paper.build('daily').map(function(q){return q.id;}); window.BREK_TODAY = '2026-07-10'; return x; })()")
        check(other != [x.split(":")[0] for x in ids1], "another day -> another issue")
        cats = page.evaluate("Brek.paper.build('daily').map(function(q){return Brek.byId[q.id].cat;})")
        check("newyear" not in cats, "the daily issue uses the normal rubrics")
        check(page.evaluate("TV.current().root.querySelectorAll('.bn-solo-opt[data-focus]').length") == 4, "four answers, all focusable")
        check(page.evaluate("TV.current().root.querySelectorAll('.bn-why').length") == 0, "no explanation before answering")
        tvshot(page, "10-paper-question")
        explore(page, "paper question")
        answers = ["right", "wrong", "right", "right", "wrong", "right", "right", "right"]
        got = 0
        for i, how in enumerate(answers):
            right = page.evaluate("Brek.paper._cur().list[Brek.paper._cur().i].right")
            if how == "right":
                goto_id(page, "o%d" % right)
                press(page, "Enter")
                got += 1
            else:
                press(page, str((right + 1) % 4 + 1))
            check(wait(lambda: fid(page) == "next"), "answer %d registered, «Дальше» focused" % (i + 1))
            if i == 0:
                check(page.evaluate("TV.current().root.querySelectorAll('.bn-right').length") == 1, "the truth is marked after answering")
                check(page.evaluate("TV.current().root.querySelectorAll('.bn-why').length") == 1, "«а вот почему» shown after answering")
                tvshot(page, "11-paper-right")
                explore(page, "paper answered")
            if i == 1:
                check(page.evaluate("TV.current().root.querySelectorAll('.bn-wrong').length") == 1, "a wrong pick is marked")
                tvshot(page, "12-paper-wrong")
            press(page, "Enter")
        check(wait(lambda: screen(page) == "paperres"), "result screen after 8 facts")
        check(page.evaluate("TV.current().root.querySelector('.bn-res-score b').textContent") == str(got), "score %d of 8" % got)
        tvshot(page, "13-paper-result")
        explore(page, "paper result")
        check(page.evaluate("TV.store.get('paperDay').score") == got, "today's result stored")
        check(page.evaluate("TV.store.get('paperStreak').n") == 1, "streak 1")
        # abandon flow
        goto_id(page, "again"); press(page, "Enter")
        check(wait(lambda: screen(page) == "paper"), "«Свежий выпуск» starts free play")
        check(page.evaluate("Brek.paper._cur().kind") == "free", "free play")
        press(page, "Escape")
        check(page.evaluate("TV.dialogOpen()"), "Back mid-issue asks before leaving")
        tvshot(page, "14-paper-abandon")
        press(page, "Escape")
        check(screen(page) == "paper" and not page.evaluate("TV.dialogOpen()"), "Back again keeps reading")
        press(page, "Escape"); press(page, "ArrowRight"); press(page, "Enter")
        check(wait(lambda: screen(page) == "home"), "«Выйти» leaves to home")
        check(T("Сегодня: %d из 8", "Today: %d of 8") % got in page.evaluate("TV.current().root.querySelector('[data-id=paper]').innerText"), "home shows today's result")
        bad = [u for u in reqs if not u.startswith("file://") and not u.startswith(DEAD_HUB + "/health") and not u.startswith(DEAD_HUB + "/packs/")
               and u != "http://192.168.55.78:8787/health"]     # the probe after saving the default address above
        check(not bad, "no network requests except the hub probes", bad[:5])

        # next day: streak continues; record persists across a reload
        print("\n[3] next day: streak, record, festive by date")
        page.evaluate("localStorage.setItem('__today', '2026-07-11')")
        page.reload()
        check(wait(lambda: page.evaluate("window.BREK_TODAY") == "2026-07-11" and screen(page) == "home"), "reloaded on the next day")
        page.wait_for_timeout(1200)
        check(page.evaluate("TV.store.get('paperBest')") == got, "record survives a reload")
        goto_id(page, "paper"); press(page, "Enter")
        for i in range(8):
            press(page, "1"); wait(lambda: fid(page) == "next"); press(page, "Enter")
        check(wait(lambda: screen(page) == "paperres"), "second day's issue finished")
        check(page.evaluate("TV.store.get('paperStreak').n") == 2, "streak 2 on the next day")
        ctx.close()

        for day, fest in [("2026-12-01", True), ("2026-12-24", True), ("2027-01-15", True), ("2027-01-16", False), ("2026-11-30", False)]:
            ctx, page, reqs = open_page(browser, day)
            wait(lambda: page.evaluate("Brek.hub.ok") is False)
            vis = not page.evaluate("TV.current().root.querySelector('.bn-festcard').hidden")
            check(vis == fest, "%s: festive card %s" % (day, "shown" if fest else "hidden"))
            check(page.evaluate("Brek.decorState().fest") == fest, "%s: decor %s" % (day, "on" if fest else "off"))
            if day == "2026-12-24":
                check(page.evaluate("Brek.decorState().flakes") == 40, "40 CSS snowflakes")
                tvshot(page, "20-home-newyear")
                explore(page, "home (December)")
                sub = page.evaluate("TV.current().root.querySelector('.bn-festcard-sub').textContent")
                check(T("сюрприз", "surprise") in sub and T("Дед", "Santa") not in sub and T("ёлк", "tree") not in sub.lower(), "festive description gives no examples", sub)
                goto_id(page, "settings"); press(page, "Enter")
                check(not page.evaluate("TV.current().root.querySelector('[data-id=snow]').hasAttribute('data-disabled')"), "«Снег» available in season")
                goto_id(page, "snow"); press(page, "Enter")
                check(not page.evaluate("Brek.decorState().snow") and page.evaluate("Brek.decorState().fest"), "snow off, garland stays")
                tvshot(page, "21-settings-newyear")
                press(page, "Enter")
                goto_id(page, "fest"); press(page, "Enter"); press(page, "Enter")
                check(page.evaluate("Brek.cfg.fest") == "off" and not page.evaluate("Brek.decorState().fest"), "festive mode «выкл» hides it in December")
                press(page, "Enter")
                press(page, "Escape")
                goto_id(page, "festpaper"); press(page, "Enter")
                check(wait(lambda: screen(page) == "paper"), "festive paper opens")
                cats = page.evaluate("Brek.paper._cur().list.map(function(q){return Brek.byId[q.id].cat;})")
                check(set(cats) == {"newyear"}, "festive paper: only New Year questions", cats)
                tvshot(page, "22-paper-newyear")
                for i in range(8):
                    press(page, "2"); wait(lambda: fid(page) == "next"); press(page, "Enter")
                check(wait(lambda: screen(page) == "paperres"), "festive paper result")
                tvshot(page, "23-paper-result-newyear")
            ctx.close()
        browser.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
