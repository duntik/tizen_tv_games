#!/usr/bin/env python3
"""«Тир» frame-time harness: the TV page in headless Chromium with the CPU throttled (6x) and no GPU (software
raster and compositing), a real hub, 2-4 shooters joined over the hub's HTTP API streaming their crosshairs at 30 Hz
(aim events, as the phone page sends them) and shooting every ~0.4 s, in each scene of the gallery. Prints one row per
scene (see tools/perfkit.py) and keeps them in shots/perf-<label>.json.

    python3 tests/perf.py [label] [--players 4] [--rate 6] [--secs 6] [--gfx auto|high|low|min] [--scenes lobby,ducks,…]
        [--src DIR]  another build's src/ (the old version: `git archive <tag> tir | tar -x -C /tmp/old`)
        [--profile]  where the main thread's time goes (a trace) and the page's JS by self time
        [--shots DIR] a screenshot of each scene · [--noaim] [--nofire] [--js CODE] for experiments
    PK_GPU=swgpu: an emulated GPU (SwiftShader) instead of none (tools/perfkit.py)
"""
import argparse, json, math, os, sys, tempfile, threading, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
os.environ.setdefault("TIR_PORT", "8996")
import common
from perfkit import HubPhone, Bench, table, save, profile, jsprofile

ap = argparse.ArgumentParser()
ap.add_argument("label", nargs="?", default="now")
ap.add_argument("--players", type=int, default=4)
ap.add_argument("--rate", type=float, default=6)
ap.add_argument("--secs", type=float, default=6)
ap.add_argument("--gfx", default=None)
ap.add_argument("--scenes", default="lobby,ducks,clay,bottles,tin")
ap.add_argument("--profile", action="store_true")
ap.add_argument("--noaim", action="store_true")
ap.add_argument("--nofire", action="store_true")
ap.add_argument("--js", default=None, help="run this in the TV page before each scene is measured (experiments)")
ap.add_argument("--shots", default=None, help="a folder for a screenshot of each scene")
ap.add_argument("--src", default=os.path.join(common.ROOT, "src"))
args = ap.parse_args()


class Phone(HubPhone):
    def __init__(self, code, name, k):
        HubPhone.__init__(self, common.PORT, code, name)
        self.k = k

    def move(self, t):
        x = 500 + 380 * math.sin(t * (0.9 + 0.23 * self.k) + self.k)
        y = 281 + 200 * math.sin(t * (1.3 + 0.17 * self.k) + 2 * self.k)
        self.aim(x, y)


def stream(phones, stop):
    """each phone sends 30 positions a second (one request in flight, as the phone page does)"""
    t0 = time.time()
    nxt = t0
    while not stop.is_set():
        t = time.time() - t0
        for p in phones:
            try:
                p.move(t)
            except Exception:
                pass
        nxt += 1 / 30.0
        time.sleep(max(0, nxt - time.time()))


FIRE_JS = """(k) => { const G = Tr.party.state(); if (!G || !G.E) return 0; const E = G.E, rt = Tr.party.roundTime();
  const seats = E.seats; const pid = seats[k % seats.length];
  const live = E.targets.filter(t => !t.hit && t.t0 + 200 < rt && t.t1 > rt + 300);
  if (k % 3 === 2 || !live.length) { Tr.party.fire(pid, 100 + (k * 137) % 800, 100 + (k * 71) % 400); return 1; }
  const tg = live[k % live.length], p = Tir.pos(tg, Math.max(0, rt - Tir.LAG)); if (!p) return 0;
  Tr.party.fire(pid, p.x, p.y); return 2; }"""
COUNT_JS = """() => { const G = Tr.party.state(); if (!G || !G.E) return 0; const rt = Tr.party.roundTime();
  return G.E.targets.filter(t => !t.hit && rt >= t.t0 && rt <= t.t1).length; }"""


def main():
    tmp = tempfile.mkdtemp(prefix="tir-perf-")
    hub = common.start_hub(tmp)
    stop = threading.Event()
    try:
        with Bench(rate=args.rate) as b:
            cfg = {"rounds": 4, "secs": 60, "reload": False, "remote": False, "pad": False}
            init = "localStorage.setItem('tv.tir.cfg', %s);" % json.dumps(json.dumps(cfg))
            if args.gfx:
                init += "localStorage.setItem('tv.tir.gfx', %s);" % json.dumps(json.dumps(args.gfx))
            tv = b.page(init=init)
            tv.goto("%s/index.html?hub=%s" % (common.serve_static(args.src), common.HUB))
            common.wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home", 15)
            tv.wait_for_timeout(1500)
            rows = [b.measure(tv, "home (idle)", args.secs)]
            if args.profile:
                profile(b, tv, 3)
            tv.keyboard.press("Enter")
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "lobby", 10)
            code = common.wait(lambda: tv.evaluate("() => Tr.party.state() && Tr.party.state().code"), 10)
            phones = [Phone(code, "P%d" % (k + 1), k) for k in range(args.players)]
            common.wait(lambda: tv.evaluate("() => Object.keys(Tr.party.state().players).length") == args.players, 10)

            def refresh_views():
                cur = tv.evaluate("() => { const c = Tr.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }")
                for p in phones:
                    p.view = cur.get(p.id)
            common.wait(lambda: (refresh_views() or all(p.view for p in phones)), 10)
            th = threading.Thread(target=stream, args=(phones, stop), daemon=True)
            if not args.noaim:
                th.start()
            scenes = args.scenes.split(",")
            if "lobby" in scenes:
                tv.wait_for_timeout(800)
                rows.append(b.measure(tv, "lobby: %d aiming" % args.players, args.secs))
                if args.profile:
                    profile(b, tv, 3)
            ok = tv.evaluate("() => Tr.party.start() && (TV.go('game'), true)")
            if not ok:
                raise SystemExit("the game did not start: " + tv.evaluate("() => JSON.stringify(Tr.party.state())")[:600])
            common.wait(lambda: tv.evaluate("() => TV.current().name") == "game", 10)
            order = tv.evaluate("() => Tr.party.state().E.scenes.slice()")
            for k, sc in enumerate(order):
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "intro", 15)
                if k == 0 and "intro" in scenes:
                    refresh_views()
                    rows.append(b.measure(tv, "intro card", args.secs))
                tv.evaluate("() => Tr.party.next()")
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "round", 5)
                refresh_views()
                if sc not in scenes:
                    tv.evaluate("() => { Tr.party.state().clock.el = 70000; }")
                    common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "rend", 5)
                    tv.evaluate("() => Tr.party.next()")
                    continue
                tv.evaluate("() => { Tr.party.state().clock.el = 34000; }")    # late in the round: the most targets
                tv.wait_for_timeout(1200)
                shots = [0]

                def during(t):
                    if t - shots[0] > 0.4 and not args.nofire:
                        shots[0] = t
                        tv.evaluate(FIRE_JS, int(t * 10))
                n = tv.evaluate(COUNT_JS)
                if args.js:
                    tv.evaluate(args.js)
                if args.shots:
                    for k2 in range(6):
                        during(time.time() + k2)
                        tv.wait_for_timeout(120)
                    os.makedirs(args.shots, exist_ok=True)
                    tv.screenshot(path=os.path.join(args.shots, "%s-%s.png" % (args.label, sc)))
                rows.append(b.measure(tv, "%s: %d aim, %d tg, shots" % (sc, args.players, n), args.secs, during=during))
                if args.profile:
                    profile(b, tv, 3, during=during)
                    jsprofile(b, tv, 3, during=during)
                    print("  animations:", tv.evaluate("() => document.getAnimations().map(a => (a.animationName || a.transitionProperty) + ' ' + (a.effect && a.effect.target ? a.effect.target.className : '')).slice(0, 12)"))
                tv.evaluate("() => { Tr.party.state().clock.el = 70000; }")
                common.wait(lambda: tv.evaluate("() => Tr.party.state().step.k") == "rend", 5)
                if k + 1 < len(order):
                    tv.evaluate("() => Tr.party.next()")
            stop.set()
            gfx = tv.evaluate("() => (window.Gfx && Gfx.level()) || '-'")
            print("\n" + table(rows))
            print("quality level at the end:", gfx)
            save(rows, os.path.join(common.ROOT, "shots", "perf-%s.json" % args.label))
    finally:
        stop.set()
        common.stop_hub(hub)


if __name__ == "__main__":
    main()
