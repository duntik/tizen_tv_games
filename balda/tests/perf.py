#!/usr/bin/env python3
"""«Балда» / Balda frame-time harness: the TV page in headless Chromium with the CPU throttled (6x) and no GPU
(software raster and compositing), a real hub, two phones joined over the hub's HTTP API (sending the same events as
the phone page). Measures the home screen, the lobby, the board early and late in a game, words played (the tile
dropping in, the traced line drawn, the word over the board), the hard computer searching a 7 × 7 board (its search
runs in slices between frames) and the remote's cursor. Prints one row per scene (tools/perfkit.py), kept in
shots/perf-<label>.json.

    python3 tests/perf.py [label] [--rate 6] [--secs 5] [--gfx auto|high|low|min] [--profile] [--shots DIR] [--src DIR]
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, os, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("BALDA_PORT", "8918")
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

STATE = "() => { const G = Bd.party.state(); return G && G.E ? { k: G.step && G.step.k, turn: G.E.turn, n: G.E.moves.length, over: G.E.over, phase: G.phase, seats: G.seats } : null; }"
VIEWS = "() => { const c = Bd.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }"
PICK = "(k) => Balda.pick(Bd.party.state().E, k % 2 ? 'medium' : 'hard', {seed: 'perf' + k})"


def main():
    tmp = tempfile.mkdtemp(prefix="bd-perf-")
    hub = common.start_hub(tmp)
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"dict": "en", "size": 5, "np": 2, "timer": 0, "check": "vote", "hints": True, "undo": True, "seats": ["phone", "phone", "phone", "phone"]}
            init = "localStorage.setItem('tv.balda.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.balda.gfx', %s);" % json.dumps(json.dumps(args.gfx))
            rows = []
            srv = common.serve_static(args.src)
            # start-up in Russian: the 48 000-word dictionary is built in slices while the home screen is up
            tv0 = b.page(init=init.replace('"dict\\": \\"en\\"', '"dict\\": \\"ru\\"'))
            tv0.goto("%s/index.html?lang=ru&hub=%s" % (srv, common.HUB))
            common.wait(lambda: tv0.evaluate("() => !!window.Bd"), 15)
            rows.append(b.measure(tv0, "start-up: the Russian dictionary builds", 2))
            ready = tv0.evaluate("() => Bd.ready('ru')")
            tv0.close()
            tv = b.page(init=init)
            tv.goto("%s/index.html?hub=%s" % (srv, common.HUB))
            common.wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 15)
            common.wait(lambda: tv.evaluate("() => Bd.ready('en')"), 30)
            tv.wait_for_timeout(1500)

            def m(label, secs=None, during=None):
                if args.shots:
                    os.makedirs(args.shots, exist_ok=True)
                    tv.screenshot(path=os.path.join(args.shots, "%s-%s.png" % (args.label, label.split(" (")[0].replace(":", "").replace(" ", "-"))))
                rows.append(b.measure(tv, label, secs or args.secs, during=during))
                if args.profile:
                    profile(b, tv, 2.5)
            m("home (idle)")
            tv.keyboard.press("Enter")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "lobby", 10)
            code = common.wait(lambda: tv.evaluate("() => Bd.party.state() && Bd.party.state().code"), 10)
            phones = [HubPhone(common.PORT, code, n) for n in ("Anna", "Ben")]
            by = {p.id: p for p in phones}
            common.wait(lambda: tv.evaluate("() => Object.keys(Bd.party.state().players).length") == 2, 10)
            tv.wait_for_timeout(800)
            m("lobby (2 phones)")
            if not tv.evaluate("() => Bd.party.start() && (TV.go('game'), true)"):
                raise SystemExit("the game did not start")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(1000)
            m("board idle (early)")

            def once(fn):
                done = []
                def f(t):
                    if not done:
                        done.append(1); fn()
                return f

            def every(fn, period):
                last = [0]
                def f(t):
                    if t - last[0] >= period:
                        last[0] = t; fn()
                return f
            kk = [0]

            def word():
                st = tv.evaluate(STATE)
                if not st or st["over"] or st["k"] != "turn":
                    return False
                pid = st["seats"][st["turn"]]["pid"]
                kk[0] += 1
                mv = tv.evaluate(PICK, kk[0])
                views = tv.evaluate(VIEWS)
                if not mv:
                    by[pid].event("action", "pass", views.get(pid)); by[pid].event("action", "pass-yes", tv.evaluate(VIEWS).get(pid))
                else:
                    by[pid].event("action", "w:%d:%s:%s" % (mv["c"], mv["l"], ".".join(map(str, mv["path"]))), views.get(pid))
                return common.wait(lambda: (tv.evaluate(STATE) or {}).get("n") == st["n"] + 1, 5)
            m("a word played (the tile, the line, the word)", 2.5, during=once(word))
            m("words (one every 1.2 s)", 4, during=every(word, 1.2))
            for k in range(8):
                word()
            tv.wait_for_timeout(3500)
            st = tv.evaluate(STATE)
            if not st["over"]:
                m("board idle (late, %d moves)" % st["n"])
            # the hard computer on 7 × 7, and the remote's cursor
            tv.evaluate("() => { Bd.party.backToLobby(); Bd.cfg.size = 7; Bd.cfg.seats[0] = 'remote'; Bd.cfg.seats[1] = 'hard'; Bd.saveCfg(); Bd.party.changed(); TV.home(); TV.go('lobby'); }")
            tv.wait_for_timeout(800)
            tv.evaluate("() => Bd.party.start() && TV.go('game')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(600)
            keys = ["ArrowRight", "ArrowRight", "ArrowUp", "ArrowLeft", "ArrowLeft", "ArrowDown"]
            kc = [0]

            def arrow():
                tv.keyboard.press(keys[kc[0] % len(keys)]); kc[0] += 1
            m("the remote's cursor (a key every 0.25 s)", 3, during=every(arrow, 0.25))
            for k in range(3):
                mv = tv.evaluate(PICK, 100 + k)
                tv.evaluate("(m) => Bd.party.remoteWord(m.c, m.l, m.path)", mv)
                common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == 0 and (tv.evaluate(STATE) or {}).get("k") == "turn", 15)
                tv.wait_for_timeout(300)
            mv = tv.evaluate(PICK, 200)
            m("hard computer thinking (7 x 7)", 3, during=once(lambda: tv.evaluate("(m) => Bd.party.remoteWord(m.c, m.l, m.path)", mv)))
            print("\n" + table(rows))
            print("the Russian dictionary was ready within the start-up scene:", ready)
            print("quality level at the end:", tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'"))
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
