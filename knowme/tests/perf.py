#!/usr/bin/env python3
"""«Насколько ты меня знаешь» / How Well Do You Know Me frame-time harness: the TV page in headless Chromium with the CPU
throttled (6x) and no GPU (software raster and compositing), a real hub, six phones joined over the hub's HTTP API
(answering with the same events as the phone page). Measures the home screen, the lobby, a question being answered
(the polaroids ticking), the reveal of a Party question (the cards flipping, a match with hearts), the postcards of
«Who said it?» and the scale's ruler, and the final screen. Prints one row per scene (tools/perfkit.py), kept in
shots/perf-<label>.json.

    python3 tests/perf.py [label] [--rate 6] [--secs 5] [--gfx auto|high|low|min] [--profile] [--shots DIR]
        [--src DIR]  another build's src/
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, os, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("KNOWME_PORT", "8938")
import common
from perfkit import HubPhone, Bench, table, save, profile

ap = argparse.ArgumentParser()
ap.add_argument("label", nargs="?", default="now")
ap.add_argument("--rate", type=float, default=6)
ap.add_argument("--secs", type=float, default=5)
ap.add_argument("--gfx", default=None)
ap.add_argument("--profile", action="store_true")
ap.add_argument("--shots", default=None, help="a folder for screenshots of the scenes")
ap.add_argument("--src", default=os.path.join(common.ROOT, "src"))
args = ap.parse_args()

VIEWS = "() => { const c = Km.party.cur(), o = {}; for (const k in c) o[k] = [c[k].id, c[k].kind]; return o; }"
STEP = "() => { const s = Km.party.state().step; return s ? s.k : null; }"
WORDS = ["Pizza", "pizza", "Sushi", "pizzas", "Pineapple pizza", "Curry"]


def main():
    tmp = tempfile.mkdtemp(prefix="km-perf-")
    hub = common.start_hub(tmp)
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"mode": "crowd", "laps": 1, "timer": 0, "depth": 0, "adult": False, "typos": True, "remote": False, "cats": None}
            init = "localStorage.setItem('tv.knowme.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.knowme.gfx', %s);" % json.dumps(json.dumps(args.gfx))
            tv = b.page(init=init)
            tv.goto("%s/index.html?hub=%s" % (common.serve_static(args.src), common.HUB))
            common.wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 15)
            tv.wait_for_timeout(1500)
            rows = []

            def m(label, secs=None, during=None):
                if args.shots:
                    os.makedirs(args.shots, exist_ok=True)
                    tv.screenshot(path=os.path.join(args.shots, "%s-%s.png" % (args.label, label.split(" (")[0].replace(":", "").replace(" ", "-"))))
                rows.append(b.measure(tv, label, secs or args.secs, during=during))
                if args.profile:
                    profile(b, tv, 2.5)

            def once(fn):
                done = []
                def f(t):
                    if not done:
                        done.append(1); fn()
                return f

            m("home (idle)")
            tv.keyboard.press("Enter")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "lobby", 10)
            code = common.wait(lambda: tv.evaluate("() => Km.party.state() && Km.party.state().code"), 10)
            phones = [HubPhone(common.PORT, code, n) for n in ("Anna", "Ben", "Cara", "Dan", "Eve", "Finn")]
            common.wait(lambda: tv.evaluate("() => Object.keys(Km.party.state().players).length") == 6, 10)
            tv.wait_for_timeout(800)
            m("lobby (6 phones)")

            def answer(k, upto=6):
                views = tv.evaluate(VIEWS)
                for i, p in enumerate(phones[:upto]):
                    vid, kind = views.get(p.id, [None, None])
                    if kind == "ans":
                        p.event("answer", "o:%d" % ((i + k) % 2), vid)
                    elif kind == "ansText":
                        p.event("submit", WORDS[(i + k) % len(WORDS)], vid)
                    elif kind == "scale":
                        p.event("submit", 3 + (i + k) % 5, vid)
                    elif kind == "pick":
                        t = tv.evaluate("(id) => Km.party.task(id)", p.id)
                        p.event("answer", "p:" + t["names"][(i + k) % len(t["names"])], vid)

            def new_game(mode):
                tv.evaluate("(m) => { if (Km.party.state().phase !== 'lobby') { Km.party.backToLobby(); } Km.cfg.mode = m; Km.saveCfg(); TV.home(); TV.go('lobby'); }", mode)
                tv.wait_for_timeout(600)
                tv.evaluate("() => Km.party.start() && TV.go('game')")
                common.wait(lambda: tv.evaluate(STEP) == "intro", 10)
                tv.evaluate("() => Km.party.revealNow()")
                common.wait(lambda: tv.evaluate(STEP) == "input", 10)
                tv.wait_for_timeout(600)

            ok = tv.evaluate("() => Km.party.start() && (TV.go('game'), true)")
            if not ok:
                raise SystemExit("the game did not start")
            common.wait(lambda: tv.evaluate(STEP) == "intro", 10)
            tv.wait_for_timeout(1200)
            m("intro (the question arrives)", 2.5)
            common.wait(lambda: tv.evaluate(STEP) == "input", 10)
            tv.wait_for_timeout(500)
            kk = [0]
            def trickle(t):
                kk[0] += 1
                if kk[0] % 20 == 0:
                    answer(kk[0], upto=min(5, kk[0] // 20))
            m("answering (polaroids tick)", 3, during=trickle)
            answer(1)
            common.wait(lambda: tv.evaluate(STEP) == "reveal", 10)
            m("reveal: cards flip, a match with hearts", 5)
            m("reveal done (idle)", 3)
            new_game("who")
            answer(0); tv.wait_for_timeout(300); answer(1)
            common.wait(lambda: tv.evaluate(STEP) == "guess", 10)
            tv.wait_for_timeout(500)
            m("who: postcards", 3)
            for k in range(6):
                answer(k); tv.wait_for_timeout(250)
            common.wait(lambda: tv.evaluate(STEP) == "reveal", 15)
            m("who: the authors revealed", 4)
            new_game("scale")
            answer(0)
            common.wait(lambda: tv.evaluate(STEP) == "reveal", 10)
            m("scale: the ruler, pins drop in", 4)
            tv.evaluate("() => { Km.party.state().E.over = true; Km.party.finish(); }")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "final", 10)
            tv.wait_for_timeout(800)
            m("final (awards)", 3)
            print("\n" + table(rows))
            print("quality level at the end:", tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'"))
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
