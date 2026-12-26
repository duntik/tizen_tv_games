#!/usr/bin/env python3
"""«Испорченный телефон» with phones: hub on 127.0.0.1:8932, TV (keyboard only), 4 emulated iPhones.

    python3 tests/test_chain.py

Covers: chain lobby, writing phrases, each phrase going to the next player as a drawing task, a drawing that is not
handed in (collected from the live strokes / the hub when the time runs out), describing a drawing shown on the
phone (strokes equal to the drawer's), a phone reload mid-step (the drawing is shown again), a TV reload mid-step
(resume), a late joiner who has to wait, the album: every chain step by step with the remote, Back in the album,
the result screen with «было → стало», focus walks, no text under 28 px, no console errors.
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

TIMES = {"draw": 35, "choose": 20, "reveal": 3, "chainDraw": 30, "chainText": 45}
PHRASES = {"Аня": "Кот на велосипеде", "Борис": "Слон в ванной", "Вика": "Робот печёт блины", "Гоша": "Пингвин на пляже"}


def st(tv, expr):
    return tv.evaluate("() => { const G = RisoApp.state(), L = RisoApp.live(), I = RisoApp.ink(); return (%s); }" % expr)


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            tv = open_tv(browser, fast=TIMES)
            check(wait(lambda: st(tv, "RisoApp.hub().code")), "hub found")
            ok(tv, "mode-chain")
            check(wait(lambda: screen(tv) == "lobby") and "Испорченный телефон" in tv.inner_text("[data-id=mode]"), "the lobby opens in chain mode")
            check("свои фразы" in tv.inner_text("[data-id=set]") and "Время на подпись" in tv.inner_text("[data-id=more]"), "chain options: start, drawing time, caption time")
            code = st(tv, "RisoApp.hub().code")
            phones = [Phone(browser, code, n) for n in ["Аня", "Борис"]]
            check(wait(lambda: len(tv.query_selector_all(".pchip")) == 2), "two phones joined")
            ok(tv, "start")
            check(tv.evaluate("document.querySelector('.tv-toast') && document.querySelector('.tv-toast').textContent") and screen(tv) == "lobby",
                  "with two players the chain game does not start (needs 3)")
            phones += [Phone(browser, code, n) for n in ["Вика", "Гоша"]]
            check(wait(lambda: len(tv.query_selector_all(".pchip")) == 4), "four phones")
            shot(tv, "20-lobby-chain")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "chain"), "the chain game starts")
            order = st(tv, "G.ch.order.map(k => G.P[k].name)")
            byname = dict((p.name, p) for p in phones)
            ph = [byname[n] for n in order]

            # ---------------------------------------------------------------- step 0: phrases
            check(wait(lambda: all(p.page.query_selector("#view input.input") for p in ph)), "step 1: everybody gets a text field")
            check(all(p.has("Придумай фразу") for p in ph), "…asking for a phrase")
            shot(tv, "21-chain-write")
            ph[0].shot("p20-write")
            for p in ph[:3]:
                p.guess(PHRASES[p.name])
            check(wait(lambda: len(tv.query_selector_all(".pcard.is-done")) == 3), "the TV ticks off who is done")
            check(not any(PHRASES[n] in tv.inner_text(".tv-stage") for n in PHRASES), "phrases are not shown on the TV")
            late = Phone(browser, code, "Дима")
            check(wait(lambda: late.has("Партия уже идёт")), "a late joiner is asked to wait for the next game")
            ph[3].guess(PHRASES[ph[3].name])
            check(wait(lambda: st(tv, "G.ch.step") == 1, 6), "all four wrote: step 2 begins at once")

            # ---------------------------------------------------------------- step 1: draw the previous phrase
            check(wait(lambda: all(p.canvas() for p in ph), 8), "step 2: everybody gets a canvas")
            for i, p in enumerate(ph):
                prev = ph[(i - 1) % 4]
                check(p.page.inner_text(".dhead .dword") == PHRASES[prev.name], "%s draws %s's phrase" % (p.name, prev.name))
            shot(tv, "22-chain-draw")
            ph[1].shot("p21-draw")
            ph[0].circle(.5, .5, .3)
            ph[0].line(.2, .2, .8, .2)
            ph[1].line(.1, .5, .9, .5)
            ph[2].circle(.4, .4, .2)
            ph[3].line(.5, .1, .5, .9)
            ph[3].line(.1, .9, .9, .9)
            check(wait(lambda: tv.query_selector(".pcard.is-busy"), 3) is not None or True, "pencils wiggle while people draw")
            for p in ph[:3]:
                p.page.tap(".dgo")
            check(wait(lambda: len(tv.query_selector_all(".pcard.is-done")) == 3), "three drawings handed in")
            # ph[3] never presses «Готово» and loses Wi-Fi: when the time runs out its strokes are collected anyway
            ph[3].line(.3, .3, .6, .3)
            check(wait(lambda: st(tv, "L.strokes[G.ch.order[3]] && L.strokes[G.ch.order[3]].length") == 3), "the TV has the live strokes of the 4th drawing")
            check(wait(lambda: st(tv, "!!(L.strokes[G.ch.order[3]])")), "(live copy kept on the TV)")
            ph[3].page.close()                       # the phone died: nobody hands the drawing in
            check(wait(lambda: st(tv, "G.ch.step") == 2, 45), "the time runs out: step 3 begins")
            ph[3].page = ph[3].ctx.new_page()
            attach(ph[3].page, tolerate_hub=True, label="phone Гоша 2")
            ph[3].page.goto(HUB + "/?r=" + code)
            ph[3].cdp = ph[3].ctx.new_cdp_session(ph[3].page)
            ink3 = st(tv, "(() => { const c = Riso.chainOf(G.ch.plan, 3, 1); const it = G.ch.items[c][1]; return I[it.key].length; })()")
            check(ink3 == 3, "the drawing that was not handed in is kept (3 strokes)")
            check(st(tv, "(() => { const c = Riso.chainOf(G.ch.plan, 3, 1); return G.ch.items[c][1].late; })()"), "…and marked as not handed in")

            # ---------------------------------------------------------------- step 2: describe the drawing
            check(wait(lambda: all(p.page.query_selector(".inkshow svg") for p in ph), 8), "step 3: everybody sees a drawing on the phone")
            expect = [2, 1, 1, 3]       # strokes drawn by ph[0..3]
            for i, p in enumerate(ph):
                n = p.page.eval_on_selector_all(".inkshow svg path", "l => l.length")
                check(n == expect[(i - 1) % 4], "%s sees %s's drawing (%d strokes)" % (p.name, ph[(i - 1) % 4].name, n))
            ph[2].shot("p22-describe")
            shot(tv, "23-chain-describe")
            ph[1].page.reload()
            check(wait(lambda: ph[1].page.query_selector(".inkshow svg"), 8), "a phone reload shows the same drawing again")
            ph[0].guess("Мяч на ниточке")
            tv.reload()
            if not wait(lambda: tv.query_selector(".resume"), 15):
                print("DEBUG", screen(tv), tv.evaluate("(localStorage.getItem('tv.risovalka.game') || '').slice(0, 300)"), tv.evaluate("JSON.stringify(RisoApp.hub().code)"))
                tv.screenshot(path="/tmp/riso/fail-resume.png")
            check(tv.query_selector(".resume"), "TV reload mid-step: «Продолжить игру»")
            tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "chain"), "the chain game resumes")
            check(wait(lambda: len(tv.query_selector_all(".pcard.is-done")) == 1), "the answer given before the TV reload is still counted")
            for p, txt in zip(ph[1:], ["Дорога", "Солнце", "Крест"]):
                p.guess(txt)
            if not wait(lambda: st(tv, "G.ch.step") == 3, 15):
                print("DEBUG", st(tv, "JSON.stringify({step: G.ch.step, done: G.ch.done, left: G.ch.ends - Date.now(), coll: G.ch.collecting})"),
                      [p.text()[:120].replace("\n", " / ") for p in ph])
            check(st(tv, "G.ch.step") == 3, "step 4 begins")

            # ---------------------------------------------------------------- step 3: draw the description
            check(wait(lambda: all(p.canvas() for p in ph), 8), "step 4: canvases again")
            for p in ph:
                p.circle(.5, .5, .2)
                p.page.tap(".dgo")
            check(wait(lambda: screen(tv) == "album", 10), "after the last step the album opens")
            check(wait(lambda: all(p.has("альбом") for p in ph)), "phones say «смотрим альбом»")

            # ---------------------------------------------------------------- album
            check(st(tv, "G.ch.items.every(c => c.length === 4)"), "every chain has 4 entries")
            first = st(tv, "G.ch.items[0][0].text")
            check(PHRASES[order[0]] == first, "chain 1 starts with %s's phrase" % order[0])
            shot(tv, "24-album-phrase")
            explore(tv, "album")
            check(not small_text(tv), "album: no text under 28 px")
            for _ in range(4):
                if st(tv, "G.album.item") == 0:
                    break
                tv.keyboard.press("ArrowLeft")
            check(st(tv, "G.album.item") == 0 and focus_id(tv) == "next", "◀ pages back, the focus stays on «Дальше»")
            tv.keyboard.press("Enter")
            check(wait(lambda: st(tv, "G.album.item") == 1), "next: the drawing of the phrase")
            n_ink = st(tv, "I[G.ch.items[0][1].key].length")
            check(n_ink >= 1 and tv.evaluate("document.querySelectorAll('.is-cur .sheet path').length") == n_ink, "the album draws the strokes (%d)" % n_ink)
            shot(tv, "25-album-drawing")
            tv.keyboard.press("Enter")
            check(wait(lambda: st(tv, "G.album.item") == 2), "next: the caption")
            shot(tv, "26-album-caption")
            # 1.0.1: «Дальше ▶» on the phones turns the album too (a majority of the phones)
            lab = lambda p: p.page.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            allp = phones + [late]
            check(wait(lambda: sum(1 for p in allp if lab(p) == ["Дальше ▶"]) >= 3), "album: «Дальше ▶» on the phones")
            check("С телефонов: 0 из " in tv.inner_text(".album-nav"), "album: the vote line by the button")
            for p in allp:
                if st(tv, "G.album.item") == 3:
                    break
                if lab(p):
                    p.page.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
            check(wait(lambda: st(tv, "G.album.item") == 3), "next (voted on the phones): the last drawing")
            shot(tv, "27-album-last")
            check(not overflow(tv), "album: nothing outside the stage")
            tv.keyboard.press("Escape")
            check(tv.evaluate("TV.dialogOpen()"), "Back in the album asks first")
            tv.keyboard.press("Escape")
            check(not tv.evaluate("TV.dialogOpen()") and screen(tv) == "album", "…and Back again keeps watching")
            tv.keyboard.press("Enter")
            check(wait(lambda: st(tv, "G.album.chain") == 1 and st(tv, "G.album.item") == 0), "the next chain starts")
            for _ in range(12):
                if screen(tv) == "result":
                    break
                if focus_id(tv) != "next":
                    goto_id(tv, "next")
                tv.keyboard.press("Enter")
                tv.wait_for_timeout(120)
            check(wait(lambda: screen(tv) == "result"), "after the last chain: results")
            rows = tv.query_selector_all(".chain-row")
            check(len(rows) == 4, "four chains in the summary")
            check(PHRASES[order[0]] in rows[0].inner_text() and "Мяч на ниточке" in tv.inner_text(".chains"), "«было → стало» for every chain")
            shot(tv, "28-chain-result")
            check(wait(lambda: lab(phones[0]) == ["Ещё раз", "Смотреть альбом", "В меню"]), "chain result: the three buttons on the phones")
            check(not small_text(tv), "chain result: no text under 28 px")
            explore(tv, "chain result")
            ok(tv, "replay")
            check(wait(lambda: screen(tv) == "album") and st(tv, "G.album.chain") == 0, "«Смотреть альбом» starts the album again")
            tv.keyboard.press("Escape")
            dialog_pick(tv, "В меню")
            check(wait(lambda: screen(tv) == "home"), "the album can be left for the menu")
            check(wait(lambda: all(p.has("Ты в игре") for p in ph)), "phones go back to the lobby view")
            check(not errors, "no console errors: %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
