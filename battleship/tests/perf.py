#!/usr/bin/env python3
"""«Морской бой» frame-time harness: the TV page in headless Chromium with the CPU throttled (6x) and no GPU (software
raster and compositing), a real hub, two phones joined over the hub's HTTP API (placing and firing with the same
events as the phone page). Measures the home screen, the placement, the battle early and late (many burning cells),
a miss, a hit and a sinking. Prints one row per scene (tools/perfkit.py), kept in shots/perf-<label>.json.

    python3 tests/perf.py [label] [--rate 6] [--secs 5] [--gfx auto|high|low|min] [--profile] [--shots DIR]
        [--src DIR]  another build's src/ (the old version: `git archive <tag> battleship | tar -x -C /tmp/old`)
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, os, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("BATTLESHIP_PORT", "8997")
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

STATE = "() => { const G = Bs.party.state(); return G && G.E ? { k: G.step && G.step.k, turn: G.E.turn, phase: G.E.phase } : null; }"
VIEWS = "() => { const c = Bs.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }"
# a cell of the enemy fleet to shoot: `mode` hit (a ship cell, never the last one of its ship), sink (the rest of a
# ship), miss (water nobody shot)
PICK = """(a) => { const G = Bs.party.state(), E = G.E, to = E.seats[0] === a.pid ? E.seats[1] : E.seats[0], m = E.marks[to];
  const ships = E.fleet[to];
  if (a.mode === 'miss') { const own = {}; ships.forEach(s => s.cells.forEach(c => own[c] = 1));
    for (let i = 0; i < 100; i++) { const j = (i * 37 + a.k * 11) % 100; if (!own[j] && m.charAt(j) === '.') return j; } return -1; }
  for (const s of ships) { const free = s.cells.filter(c => m.charAt(c) === '.');
    if (a.mode === 'hit' && free.length > 1) return free[0];
    if (a.mode === 'sink' && free.length >= 1 && s.n > 1) return free[0]; }
  return -1; }"""


def main():
    tmp = tempfile.mkdtemp(prefix="bs-perf-")
    hub = common.start_hub(tmp)
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"gap": True, "auto": True, "again": False, "timer": 0}
            init = "localStorage.setItem('tv.battleship.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.battleship.gfx', %s);" % json.dumps(json.dumps(args.gfx))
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
            code = common.wait(lambda: tv.evaluate("() => Bs.party.state() && Bs.party.state().code"), 10)
            phones = [HubPhone(common.PORT, code, n) for n in ("Anna", "Ben")]
            by = {p.id: p for p in phones}
            common.wait(lambda: tv.evaluate("() => Object.keys(Bs.party.state().players).length") == 2, 10)
            tv.wait_for_timeout(800)
            m("lobby (2 phones)")
            ok = tv.evaluate("() => Bs.party.start() && (TV.go('game'), true)")
            if not ok:
                raise SystemExit("the game did not start")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "game", 10)
            tv.wait_for_timeout(1200)
            m("placement")
            tv.evaluate("() => Bs.party.autoPlace()")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "start", 10)
            tv.evaluate("() => Bs.party.next()")
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 10)
            tv.wait_for_timeout(1000)
            m("battle idle (early)")

            def fire(mode, k, skip=True):
                st = tv.evaluate(STATE)
                pid = st["turn"]
                cell = tv.evaluate(PICK, {"pid": pid, "mode": mode, "k": k})
                if cell < 0:
                    return False
                views = tv.evaluate(VIEWS)
                by[pid].event("action", "fire:%d" % cell, views.get(pid))
                common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "shot", 5)
                if skip:
                    tv.evaluate("() => Bs.party.next()")
                    common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 5)
                return True
            # one shot of each kind, measured over its animation
            for mode, secs in (("miss", 1.9), ("hit", 2.1), ("sink", 2.9)):
                fire("miss", 1)                     # hand the turn back and forth so both seas get marks
                if not fire(mode, 2, skip=False):
                    continue
                m("shot: " + mode, secs)
                common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 8)
            # late battle: many burning cells on both seas, the sunk ships as wrecks
            for k in range(4):
                fire("sink", k)
            for k in range(44):
                if not fire("hit", k):
                    fire("miss", k)
            tv.wait_for_timeout(1200)
            n = tv.evaluate("() => document.querySelectorAll('.bs-cell.is-x').length")
            m("battle idle (late, %d fires)" % n)
            fire("miss", 3, skip=False)
            m("shot: miss (late)", 1.9)
            common.wait(lambda: (tv.evaluate(STATE) or {}).get("k") == "turn", 8)
            fire("hit", 3, skip=False)
            m("shot: hit (late)", 2.1)
            print("\n" + table(rows))
            print("quality level at the end:", tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'"))
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
