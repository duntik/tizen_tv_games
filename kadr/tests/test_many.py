#!/usr/bin/env python3
"""«Кадр» with 8 phones: lobby, question and reveal layouts stay inside the screen and do not overlap
(rows vs. the «Дальше» button), «и ещё N» for long lists, final standings with 8 players.

    python3 tests/test_many.py
"""
import sys, time, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from test_solo import st, wait_for, tv_text, look_ok, end_game
from test_party import join, tap_opt, phone_opts, wait, CODE, type_answer
from playwright.sync_api import sync_playwright

NAMES = ["Аня", "Борис", "Вика", "Гоша", "Даша", "Егор", "Жанна", "Зоя"]


def overlaps(tv, a, b):
    return tv.evaluate("""([a, b]) => { const A = document.querySelectorAll(a), B = document.querySelector(b); if (!B) return false;
      const rb = B.getBoundingClientRect(); return Array.from(A).some(e => { const r = e.getBoundingClientRect();
      return r.bottom > rb.top - 8 && r.top < rb.bottom && r.right > rb.left && r.left < rb.right; }); }""", [a, b])


def main():
    tmdb = start_tmdb(); hub = start_hub(); wait_pack()
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx, tv = tv_page(b, day="2026-07-01")
            attach(tv)
            tv.goto(URL); wait_for(tv, "KADR.pack().frames > 100 && KADR.hub().code")
            ok(tv, "mode-frame"); tv.wait_for_timeout(400)
            CODE[0] = tv.evaluate("() => KADR.hub().code")
            phones = [join(b, n) for n in NAMES]
            check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.lobby-players .pl').length") == 8, 15), "8 players in the lobby")
            shot(tv, "60-lobby-8"); look_ok(tv, "lobby 8")
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(wait(lambda: len(phone_opts(phones[-1])) == 4, 10), "all phones get the question")
            c = st(tv, "G.R.correct")
            for i, p in enumerate(phones[:7]):
                tap_opt(p, c if i % 2 == 0 else (c + 1) % 4)
            check(wait(lambda: L("ответили 7 из 8", "answered 7 of 8") in tv_text(tv).lower()), "7 of 8 answered")
            shot(tv, "61-q-8"); look_ok(tv, "q 8")
            check(not overlaps(tv, ".side-ans-row .who", ".opt:last-child"), "answer chips below the options")
            tap_opt(phones[7], c)
            wait_for(tv, "G.phase === 'reveal'", 6)
            tv.wait_for_timeout(300)
            shot(tv, "62-reveal-8"); look_ok(tv, "reveal 8")
            check(not overlaps(tv, ".res-row, .res-more", ".next-btn"), "result rows never run under «Дальше»")
            check(L("и ещё", "more —") in tv_text(tv), "«и ещё N» for the rest")
            for k in range(60):
                if screen(tv) == "result":
                    break
                ph = st(tv, "G && G.phase")
                if ph in ("q", "reveal"):
                    tv.keyboard.press("Enter")
                tv.wait_for_timeout(250)
            check(screen(tv) == "result", "8-player game finished")
            shot(tv, "63-result-8"); look_ok(tv, "result 8")
            check(tv.evaluate("() => document.querySelectorAll('.stand').length") == 8, "standings: 8 rows")
            # typed answers with 8 players
            ok(tv, "again"); wait_for(tv, "G && G.phase === 'q'")
            end_game(tv)
            ok(tv, "mode-frame"); tv.wait_for_timeout(300)
            ok(tv, "opt-answer"); tv.wait_for_timeout(200)
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            for i, p in enumerate(phones):
                type_answer(p, "ответ номер %d" % i)
            wait_for(tv, "G.phase === 'reveal'", 8)
            tv.wait_for_timeout(300)
            shot(tv, "64-typed-8"); look_ok(tv, "typed 8")
            check(not overlaps(tv, ".res-row, .res-more", ".next-btn"), "typed rows never run under «Дальше»")
            explore(tv, "typed 8")
            end_game(tv)
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub); stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
