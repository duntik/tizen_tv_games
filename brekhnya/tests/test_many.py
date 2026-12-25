#!/usr/bin/env python3
"""Eight players (the maximum) plus a ninth who becomes a spectator: one question where two players time out,
so the TV shows nine answers and every phone exactly eight; long lies; layout of the crowded screens.

    python3 tests/test_many.py
"""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_party import join, ph_kind, ph_opts, ph_title, type_lie, tap
from playwright.sync_api import sync_playwright

NAMES = ["Аня", "Борис", "Вика", "Гоша", "Даша", "Егор", "Женя", "Зоя", "Игорь"]
LIES = ["Пушистых ленивцев", "Детёнышей альпака", "Совсем маленьких свинок", "Ёжиков",
        "Сов", "Морских котиков в аквариуме", "x"]


def main():
    tmp = tempfile.mkdtemp(prefix="brek-many-")
    make_pack(tmp)
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.BREK_TODAY = '2026-07-10';")
            tv = ctx.new_page(); watch(tv, "tv")
            iphone = pw.devices["iPhone 13"]
            phones = []
            for n in NAMES:
                p = b.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
            tv.goto("file://" + SRC + "?" + LANGQ + "hub=" + HUB)
            check(wait(lambda: T("на связи", "online") in hubchip(tv)), "hub detected")
            press(tv, "Enter")
            check(wait(lambda: screen(tv) == "lobby" and tv.evaluate("!!(Brek.party.state() && Brek.party.state().code)")), "lobby")
            code = tv.evaluate("Brek.party.state().code")
            for n, p in zip(NAMES, phones):
                join(p, code, n)
            check(wait(lambda: len(tv.evaluate("Brek.party.state().order")) == 9), "nine players joined")
            check(T("зрители", "the rest watch") in tv.evaluate("TV.current().root.innerText"), "lobby says the ninth will watch")
            tvshot(tv, "a0-lobby-9")
            tv.evaluate("Brek.cfg.write = 30")
            goto_id(tv, "start"); press(tv, "Enter")
            check(wait(lambda: tv.evaluate("Brek.party.state().phase") == "pick"), "pick")
            g = tv.evaluate("Brek.party.state()")
            check(len(g["Q"]["roster"]) == 8, "eight play")
            spectator = phones[8]
            check(wait(lambda: T("Мест нет", "No seats left") in ph_title(spectator)), "the ninth sees «Мест нет»", ph_title(spectator))
            press(tv, "Enter")       # pick for the chooser
            check(wait(lambda: tv.evaluate("Brek.party.state().phase") == "write"), "write")
            # worst case for the layout: the longest question of the set
            tv.evaluate("""(function(){ var g = Brek.party.state(); var it = Brek.data.items.reduce(function(a, b){ return b.q.length > a.q.length ? b : a; });
              g.Q.item = it.id; Object.keys(g.players).forEach(function(id){ Brek.party.sendPhase(id); }); Brek.party.repaint(); })()""".replace("OCTO", T("осьминога ____ сердца", "An octopus has ____ hearts")))
            check(tv.evaluate("Brek.byId[Brek.party.state().Q.item].q.length") >= T(121, 100), "longest question in place")
            qhead = tv.evaluate("Brek.byId[Brek.party.state().Q.item].q.slice(0, 16)")
            check(wait(lambda: all(qhead in p.evaluate("document.querySelector('#view').innerText") for p in phones[:8])), "phones got the new question")
            for i in range(6):
                type_lie(phones[i], LIES[i])
            type_lie(phones[6], LIES[6])
            check(wait(lambda: T("коротко", "Too short") in ph_title(phones[6])), "a one-letter lie is refused", ph_title(phones[6]))
            tvshot(tv, "a1-write-8")
            check(wait(lambda: tv.evaluate("Brek.party.state().phase") == "vote", 40), "timeout -> vote")
            q = tv.evaluate("Brek.party.state().Q")
            check(len(q["options"]) == 9, "six lies + two house lies + truth = 9", len(q["options"]))
            for i in range(8):
                check(wait(lambda: ph_kind(phones[i]) == "choice" and len(ph_opts(phones[i])) == 8), "%s sees 8 answers" % NAMES[i], ph_opts(phones[i]))
            tvshot(tv, "a2-vote-9")
            shot(phones[0], "pa2-vote-8")
            tr = [o for o in q["options"] if o["truth"]][0]
            for i in range(8):
                tap(phones[i], tr["text"])
            check(wait(lambda: T("лайк", "like") in ph_title(phones[0]).lower()), "like screen")
            check(len(ph_opts(phones[0])) <= 8, "like screen fits 8 buttons", ph_opts(phones[0]))
            shot(phones[0], "pa3-like")
            press(tv, "Enter")        # «Не ждать»
            check(wait(lambda: tv.evaluate("Brek.party.state().phase") == "reveal"), "reveal")
            check(tv.evaluate("Brek.party.state().Q.order.length") == 1, "only the truth was picked: one card")
            press(tv, "Enter")
            tvshot(tv, "a3-reveal-all-found")
            press(tv, "Enter")
            tvshot(tv, "a4-summary-9")
            press(tv, "Enter")
            check(wait(lambda: tv.evaluate("Brek.party.state().phase") == "scores"), "scores")
            tvshot(tv, "a5-scores-9")
            b.close()
    finally:
        stop_hub(hub)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
