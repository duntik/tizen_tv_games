#!/usr/bin/env python3
"""«Крестики-нолики Ultimate» frame-time harness: the TV page in headless Chromium with the CPU throttled (6x) and no
GPU (software raster and compositing), a real hub, two phones joined over the hub's HTTP API (moving with the same
events as the phone page). Measures the home screen, the lobby, the board early and late in a game, a move (the mark
drawn in), a small board won (the big mark), the winning line, and the hard computer thinking (its search runs in
slices between frames). Prints one row per scene (tools/perfkit.py), kept in shots/perf-<label>.json.

    python3 tests/perf.py [label] [--rate 6] [--secs 5] [--gfx auto|high|low|min] [--profile] [--shots DIR]
        [--src DIR]  another build's src/
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, os, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("ULTIMATE_PORT", "8984")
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

STATE = "() => { const G = Ut.party.state(); return G && G.E ? { k: G.step && G.step.k, turn: G.E.turn, n: G.E.moves.length, winner: G.E.winner, phase: G.phase, boards: G.E.boards, seats: G.seats } : null; }"
VIEWS = "() => { const c = Ut.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }"
# a move for the side to move: `mode` win (a cell that wins a small board, if any), quiet (one that doesn't), any
PICK = """(a) => { const E = Ut.party.state().E, L = Ttt.legal(E), S = Ttt._sim, s = S.toSim(E);
  const wins = L.filter(g => S.winsBoard(s, g) && !S.winsGame(s, g)), quiet = L.filter(g => !S.winsBoard(s, g));
  const list = a.mode === 'win' ? wins : (a.mode === 'quiet' ? quiet : L);
  if (!list.length) return -1; const g = list[(a.k * 7) % list.length]; return Ttt.rc(g); }"""


def main():
    tmp = tempfile.mkdtemp(prefix="ut-perf-")
    hub = common.start_hub(tmp)
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"mode": "ultimate", "hints": True, "open": False, "timer": 0, "X": "phone", "O": "phone"}
            init = "localStorage.setItem('tv.ultimate.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.ultimate.gfx', %s);" % json.dumps(json.dumps(args.gfx))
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
            m("home (idle)")
            tv.keyboard.press("Enter")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "lobby", 10)
            code = common.wait(lambda: tv.evaluate("() => Ut.party.state() && Ut.party.state().code"), 10)
            phones = [HubPhone(common.PORT, code, n) for n in ("Anna", "Ben")]
            by = {p.id: p for p in phones}
            common.wait(lambda: tv.evaluate("() => Object.keys(Ut.party.state().players).length") == 2, 10)
            tv.wait_for_timeout(800)
            m("lobby (2 phones)")
            ok = tv.evaluate("() => Ut.party.start() && (TV.go('game'), true)")
            if not ok:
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
            def move(mode, k):
                st = tv.evaluate(STATE)
                side = st["turn"]
                pid = st["seats"][side]["pid"]
                i = tv.evaluate(PICK, {"mode": mode, "k": k})
                if i < 0:
                    return False
                views = tv.evaluate(VIEWS)
                by[pid].event("action", "fire:%d" % i, views.get(pid))
                return common.wait(lambda: (tv.evaluate(STATE) or {}).get("n") == st["n"] + 1, 5)
            move("quiet", 1)
            kk = [100]
            def qm():
                kk[0] += 1; move("quiet", kk[0])
            m("moves (a mark drawn in every 0.5 s)", 3, during=every(qm, 0.5))
            for k in range(14):
                move("quiet", k + 3)
            won = False
            for k in range(30):
                if tv.evaluate(PICK, {"mode": "win", "k": k}) >= 0:
                    m("a board won (the big mark)", 1.5, during=once(lambda: move("win", k)))
                    won = True
                    break
                move("quiet", k + 20)
            for k in range(20):
                st = tv.evaluate(STATE)
                if st["winner"]:
                    break
                move("any", k + 60)
            tv.wait_for_timeout(800)
            st = tv.evaluate(STATE)
            if not st["winner"]:
                m("board idle (late, %d moves)" % st["n"])
            # the hard computer: a new game, a phone against it
            tv.evaluate("() => { Ut.party.backToLobby(); Ut.cfg.O = 'hard'; Ut.saveCfg(); Ut.party.changed(); TV.home(); TV.go('lobby'); }")
            tv.wait_for_timeout(800)
            tv.evaluate("() => Ut.party.start() && TV.go('game')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(600)
            for k in range(6):
                move("quiet", k)
                common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == "X" or (tv.evaluate(STATE) or {}).get("winner"), 10)
            m("hard computer thinking", 2.1, during=once(lambda: move("quiet", 9)))
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("turn") == "X", 10)
            for k in range(60):
                st = tv.evaluate(STATE)
                if st["winner"]:
                    break
                if st["turn"] == "X":
                    move("any", k)
                tv.wait_for_timeout(200)
            st = tv.evaluate(STATE)
            if st["winner"] and st["winner"] != "D":
                m("the winning line", 1.4)
            # infinite 3 × 3, phone against phone: six moves, then X to move with its oldest blinking (the board's
            # timer below «high»), then the 4th mark (the oldest fades out)
            tv.evaluate("() => { Ut.party.backToLobby(); Ut.cfg.mode = 'infinite'; Ut.cfg.O = 'phone'; Ut.saveCfg(); const G = Ut.party.state(); Object.keys(G.players).forEach(k => G.players[k].watch = false); Ut.party.changed(); TV.home(); TV.go('lobby'); }")
            tv.wait_for_timeout(800)
            tv.evaluate("() => Ut.party.start() && TV.go('game')")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") in ("start", "turn"), 10)
            def put(i):
                st = tv.evaluate(STATE)
                pid = st["seats"][st["turn"]]["pid"]
                by[pid].event("action", "fire:%d" % i, tv.evaluate(VIEWS).get(pid))
                return common.wait(lambda: (tv.evaluate(STATE) or {}).get("n") == st["n"] + 1, 5)
            for i in (5, 3, 1, 4, 2, 0):
                put(i)
            tv.wait_for_timeout(800)
            m("infinite 3x3: the oldest blinking")
            m("infinite 3x3: a mark vanishes", 1.2, during=once(lambda: put(8)))
            print("\n" + table(rows))
            print("quality level at the end:", tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'"), "· a board won measured:", won)
            print("the computer's search:", tv.evaluate("() => Ut.AI_BUDGET"), "ms of work per move")
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
