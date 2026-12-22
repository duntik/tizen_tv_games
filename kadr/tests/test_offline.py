#!/usr/bin/env python3
"""«Кадр» without frames: (1) no hub at all — nothing crashes, the home screen explains the setup, the frame modes are
locked, «По описанию», «Год выпуска» (title cards) and «Фильм дня» are fully playable from the bundled set, and the
only network traffic is the two probes of the hub; (2) a hub without a TMDB key — the setup screen says «нет ключа»,
a wrong key says so too, and after the right key is put on the server «Проверить» rebuilds the pack and unlocks the
frame modes without restarting the TV app.

    python3 tests/test_offline.py
"""
import sys, time, json, os
from pathlib import Path
from urllib.parse import urlparse
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from test_solo import st, wait_for, tv_text, look_ok, answer_digit, end_game
from playwright.sync_api import sync_playwright


def main():
    tmdb = None
    hub = None
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            print("== no hub")
            ctx, tv = tv_page(b, day="2026-07-01", hub=False)
            attach(tv, tolerate_hub=True)
            reqs = []
            tv.on("request", lambda r: reqs.append(r.url))
            tv.goto(URL)
            tv.wait_for_timeout(3500)
            txt = tv_text(tv)
            check("Кадры не подключены" in txt and "Без телефонов" in txt, "chips: no frames, no phones")
            check("Кадров пока нет" in txt and "как подключить" in txt, "home explains what is missing")
            check(tv.evaluate("() => document.querySelectorAll('.mode-tile.is-locked').length") == 2, "frame modes locked")
            check("Фильм дня" in txt, "daily falls back to «Фильм дня» (plot)")
            shot(tv, "40-home-no-hub"); look_ok(tv, "home no hub"); explore(tv, "home no hub")
            ok(tv, "setup"); tv.wait_for_timeout(3200)
            status = tv.evaluate("() => document.querySelector('.setup-status').innerText")
            check("не отвечает" in status and "нужен хаб" in status, "setup: hub down, frames need the hub")
            shot(tv, "41-setup-no-hub"); look_ok(tv, "setup no hub")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            ok(tv, "mode-frame"); tv.wait_for_timeout(400)
            check(screen(tv) == "setup", "a locked frame mode opens the setup steps")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)

            print("== «По описанию» from the bundled set")
            ok(tv, "mode-plot"); tv.wait_for_timeout(400)
            check("нет хаба" in tv_text(tv) and "Начать · пультом" in tv_text(tv), "lobby: no hub, play with the remote")
            shot(tv, "42-lobby-no-hub"); look_ok(tv, "lobby no hub"); explore(tv, "lobby no hub")
            while json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.prefs')"))["rounds"] != 5:
                ok(tv, "opt-rounds")
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.mode === 'plot' && G.seq.every(id => id[0] === 'b')"), "plot game from bundled films")
            for i in range(5):
                wait_for(tv, "G.n === %d && G.phase === 'q'" % i)
                answer_digit(tv, i != 2)
                if i == 0:
                    check(tv.evaluate("() => !document.querySelector('.film-full') && !!document.querySelector('.film-card-title')"), "reveal without frames: an intertitle with the title")
                    shot(tv, "43-plot-reveal-offline"); look_ok(tv, "plot reveal offline")
                tv.keyboard.press("Enter")
            tv.wait_for_timeout(600)
            check(screen(tv) == "result" and "Угадано 4 из 5" in tv_text(tv), "plot game finished: 4 of 5")
            ok(tv, "menu"); tv.wait_for_timeout(300)

            print("== «Год выпуска» with title cards")
            ok(tv, "mode-year"); tv.wait_for_timeout(300)
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(tv.evaluate("() => !!document.querySelector('.film-card-title') && !!document.querySelector('.film-card-text')"), "year question: title card with the plot line")
            shot(tv, "44-year-offline"); look_ok(tv, "year offline")
            tv.keyboard.press("Enter"); wait_for(tv, "G.phase === 'reveal'")
            check(st(tv, "G.R.ans.tv.v === 1990"), "answered with the picker's start value")
            end_game(tv)

            print("== «Фильм дня» without frames")
            ok(tv, "mode-daily"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.daily && G.cfg.mode === 'plot' && G.seq.length === 5"), "daily: 5 plot rounds")
            end_game(tv)
            others = [u for u in reqs if not u.startswith("file://")]
            paths = set(urlparse(u).path for u in others)
            check(all(u.startswith("http://127.0.0.1:%d/" % (PORT + 40)) for u in others), "no network except the hub address: %s" % sorted(set(others))[:4])
            check(paths <= {"/health", "/packs/kadr_films.json"}, "only the hub probes /health and the pack: %s" % sorted(paths))
            ctx.close()

            print("== hub without a TMDB key")
            tmdb = start_tmdb()
            hub = start_hub(key=None)
            wait_pack(("error",))
            ctx, tv = tv_page(b, day="2026-07-01")
            attach(tv, tolerate_hub=True)
            tv.goto(URL); tv.wait_for_timeout(2500)
            check("Хаб на связи" in tv_text(tv) and "Кадры не подключены" in tv_text(tv), "hub up, frames missing")
            ok(tv, "setup"); tv.wait_for_timeout(1500)
            check("нет ключа TMDB" in tv.evaluate("() => document.querySelector('.setup-status').innerText"), "setup: «нет ключа TMDB на сервере»")
            shot(tv, "45-setup-no-key"); look_ok(tv, "setup no key"); explore(tv, "setup no key")
            cfg = os.path.join(hub.tmp, "none.json")
            write_config(cfg, key="wrong")
            ok(tv, "check")
            check(wait_text(tv, "TMDB не принял ключ", 20), "wrong key: after the rebuild «TMDB не принял ключ»")
            write_config(cfg)
            time.sleep(1.1)
            ok(tv, "check")
            check(wait_text(tv, "собираются", 3) or wait_text(tv, "353", 3), "right key: «собираются…»")
            check(wait_text(tv, "353 фильма", 40), "after the build the TV loads it by itself: «353 фильма»")
            shot(tv, "46-setup-after-key")
            tv.keyboard.press("Escape"); tv.wait_for_timeout(500)
            check("Кадры: 353" in tv_text(tv) and tv.evaluate("() => document.querySelectorAll('.mode-tile.is-locked').length") == 0, "home: frame modes unlocked without a restart")
            ctx.close()
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


def wait_text(tv, text, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        if text in tv.evaluate("() => (document.querySelector('.setup-status') || document.body).innerText"):
            return True
        time.sleep(0.2)
    return False


if __name__ == "__main__":
    main()
