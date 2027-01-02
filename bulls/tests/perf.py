#!/usr/bin/env python3
"""«Быки и коровы» / Bulls and Cows frame-time harness: the TV page in headless Chromium with the CPU throttled (6x)
and no GPU (software raster and compositing), a real hub, two phones joined over the hub's HTTP API (sending the same
events as the phone page). Measures the home screen, the lobby, the safes early and late in a duel, a guess answered
(the row coming in, its lamps lighting one by one), guesses one every 1.2 s, the remote's keypad, the hard computer
searching (4 unique digits, and 6 digits with repeats: a million codes narrowed down in slices) and the final screen.
Prints one row per scene (tools/perfkit.py), kept in shots/perf-<label>.json.

    python3 tests/perf.py [label] [--rate 6] [--secs 5] [--gfx auto|high|low|min] [--profile] [--shots DIR] [--src DIR]
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, os, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("BULLS_PORT", "8921")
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

STATE = "() => { const G = Bc.party.state(); return G && G.E ? { k: G.step && G.step.k, turn: G.E.turn, over: G.E.over, ephase: G.E.phase, rows: G.E.sides.map(s => s.rows.length), phase: G.phase, seats: G.seats } : null; }"
VIEWS = "() => { const c = Bc.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }"


def main():
    tmp = tempfile.mkdtemp(prefix="bc-perf-")
    hub = common.start_hub(tmp)
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"mode": "duel", "kind": "digits", "len": {"digits": 4, "words": 5, "colors": 4}, "rep": {"digits": False, "words": True, "colors": True}, "ncol": 6,
                   "dict": "en", "timer": 0, "max": 0, "fair": "equal", "hints": True, "np": 2, "teams": False, "level": "hard", "role": "both", "seats": ["phone", "phone", "phone", "phone"]}
            init = "localStorage.setItem('tv.bulls.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.bulls.gfx', %s);" % json.dumps(json.dumps(args.gfx))
            rows = []
            srv = common.serve_static(args.src)
            tv = b.page(init=init)
            tv.goto("%s/index.html?hub=%s" % (srv, common.HUB))
            common.wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 15)
            rows.append(b.measure(tv, "start-up (home)", 2))
            tv.wait_for_timeout(1000)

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
            code = common.wait(lambda: tv.evaluate("() => Bc.party.state() && Bc.party.state().code"), 10)
            phones = [HubPhone(common.PORT, code, n) for n in ("Anna", "Ben")]
            by = {p.id: p for p in phones}
            common.wait(lambda: tv.evaluate("() => Object.keys(Bc.party.state().players).length") == 2, 10)
            tv.wait_for_timeout(800)
            m("lobby (2 phones)")
            if not tv.evaluate("() => Bc.party.start() && (TV.go('game'), true)"):
                raise SystemExit("the game did not start")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("ephase") == "set", 10)
            st = tv.evaluate(STATE)
            views = tv.evaluate(VIEWS)
            by[st["seats"][0]["pid"]].event("action", "s:1234", views.get(st["seats"][0]["pid"]))
            by[st["seats"][1]["pid"]].event("action", "s:5678", views.get(st["seats"][1]["pid"]))
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(1000)
            m("the safes idle (early)")
            kk = [0]

            def guess():
                s = tv.evaluate(STATE)
                if not s or s["over"] or s["k"] != "turn":
                    return False
                pid = s["seats"][s["turn"]]["pid"]
                kk[0] += 1
                g = tv.evaluate("(k) => { const E = Bc.party.state().E; let g; const r = Bulls.rng('perf' + k); do { g = Bulls.randomCode(E.spec, r); } while (g === E.locks[E.sides[E.turn].t].code || E.sides[E.turn].rows.some(x => x.g === g)); return g; }", kk[0])
                by[pid].event("action", "g:" + g, tv.evaluate(VIEWS).get(pid))
                return common.wait(lambda: sum((tv.evaluate(STATE) or {}).get("rows", [0])) == sum(s["rows"]) + 1, 5)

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
            m("a guess answered (the row, the lamps)", 2.5, during=once(guess))
            m("guesses (one every 1.2 s)", 4, during=every(guess, 1.2))
            for k in range(10):
                guess()
            tv.wait_for_timeout(1500)
            s = tv.evaluate(STATE)
            if not s["over"]:
                m("the safes idle (late, %d guesses)" % sum(s["rows"]))
            # the remote's keypad, the hard computer
            tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.mode = 'ai'; Bc.cfg.level = 'hard'; Bc.cfg.seats[0] = 'remote'; Bc.fixSeats(); Bc.saveCfg(); Bc.party.changed(); TV.home(); TV.go('lobby'); }")
            tv.wait_for_timeout(800)
            tv.evaluate("() => Bc.party.start() && TV.go('game')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("ephase") == "set", 10)
            tv.evaluate("() => Bc.party.remoteSet(0, '2468')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(600)
            keys = ["ArrowRight", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "ArrowLeft"]
            kc = [0]

            def arrow():
                tv.keyboard.press(keys[kc[0] % len(keys)]); kc[0] += 1
            m("the remote's keypad (a key every 0.25 s)", 3, during=every(arrow, 0.25))
            for g in ("1357", "9024"):
                tv.evaluate("(g) => Bc.party.remoteGuess(0, g)", g)
                common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == 0 and (tv.evaluate(STATE) or {}).get("k") == "turn", 15)
                tv.wait_for_timeout(300)
            m("hard computer thinking (4 digits)", 3, during=once(lambda: tv.evaluate("() => Bc.party.remoteGuess(0, '8613')")))
            # a million codes: 6 digits with repeats, the hints narrow them down in slices
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == 0, 15)
            tv.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.len.digits = 6; Bc.cfg.rep.digits = true; Bc.saveCfg(); Bc.party.changed(); TV.home(); TV.go('lobby'); }")
            tv.wait_for_timeout(800)
            tv.evaluate("() => Bc.party.start() && TV.go('game')")
            tv.evaluate("() => Bc.party.remoteSet(0, '246813')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(600)
            m("hard computer + hints (6 digits, repeats: 10^6 codes)", 4, during=once(lambda: tv.evaluate("() => Bc.party.remoteGuess(0, '112233')")))
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == 0, 20)
            tv.evaluate("() => { const E = Bc.party.state().E; Bulls.quit(E, 1); Bc.party.finish(); }")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "final", 6)
            tv.wait_for_timeout(800)
            m("the final screen", 3)
            print("\n" + table(rows))
            print("quality level at the end:", tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'"))
            tv.evaluate("() => { Bc.cfg.len.digits = 4; Bc.cfg.rep.digits = false; Bc.saveCfg(); }")
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
