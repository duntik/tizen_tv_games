#!/usr/bin/env python3
"""Smoke test of the built LG game packages (build/lg/com.duntik.lg.*, made by `python3 lg/build.py --all --no-package`):
each game page opens in desktop Chromium with the webOS shim (lg/tests/shim.js), games with phones through the loader
and their own hub service (run here with --dev), shows its first screen without page errors, and answers arrows + OK.
Quiz also gets one phone on the TV hub's phone page. Run: python3 lg/tests/games_smoke.py [game ...]"""
import glob, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NODE = os.environ.get("LG_NODE", "node")
apps = sorted(glob.glob(os.path.join(ROOT, "build", "lg", "com.duntik.lg.*")))
apps = [a for a in apps if not a.endswith(".lab")]
if sys.argv[1:]:
    apps = [a for a in apps if any(a.endswith("." + g.replace("-", "")) for g in sys.argv[1:])]
fails = []
def check(c, label, extra=""):
    print(("  PASS  " if c else "  FAIL  ") + label + ("" if c else " -- " + str(extra)[:500]))
    if not c: fails.append(label)
with sync_playwright() as p:
    b = p.chromium.launch()
    for a in apps:
        if not os.path.isdir(a):
            continue
        app_id = os.path.basename(a)
        info = json.load(open(os.path.join(a, "app", "appinfo.json")))
        svc = None
        port = None
        if os.path.isdir(os.path.join(a, "service")):
            port = json.load(open(os.path.join(a, "service", "lg-service.json")))["port"]
            svc = subprocess.Popen([NODE, os.path.join(a, "service", "main.js"), "--port", str(port), "--res", os.path.join(a, "service", "res"),
                                    "--dev", "--state", "/tmp/%s.json" % app_id], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            for _ in range(100):
                try: urllib.request.urlopen("http://127.0.0.1:%d/health" % port, timeout=0.5); break
                except Exception: time.sleep(0.05)
        try:
            pg = b.new_page(viewport={"width": 1920, "height": 1080})
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.add_init_script("window.LG_APP_ID=%s; window.LG_DEV_HUB='http://127.0.0.1:%s';" % (json.dumps(app_id), port or 0))
            pg.add_init_script(path=os.path.join(ROOT, "lg", "tests", "shim.js"))
            pg.goto("file://" + os.path.join(a, "app", "index.html"))
            time.sleep(4)
            text = pg.inner_text("body")
            check(len(text.strip()) > 20, "%s: first screen (%s)" % (app_id, text.strip()[:60].replace("\n", " | ")))
            if port:
                check(pg.url.endswith("/game/index.html"), "%s: the loader opened the game page" % app_id, pg.url)
                hub = pg.evaluate("window.LG_HUB")
                check(hub and hub.get("via") == "tv" and pg.evaluate("window.PARTY_URL") == hub.get("url"), "%s: TV hub chosen" % app_id, hub)
            pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowUp"); pg.keyboard.press("Enter"); time.sleep(1)
            check(pg.evaluate("window.TV && TV.platform") == "webos", "%s: tvkit sees webOS" % app_id)
            if pg.evaluate("typeof window.Gfx === 'object'"):
                # games with kit gfx.js: auto graphics start at «low» on a TV; the frame record goes to the TV's own hub
                check(pg.evaluate("[Gfx.mode(), Gfx.level()]") == ["auto", "low"], "%s: graphics auto, starting at low on webOS" % app_id, pg.evaluate("[Gfx.mode(), Gfx.level()]"))
                if port:
                    pg.evaluate("() => { Gfx.watch(1500); }"); time.sleep(0.3)
                    pg.evaluate("() => Gfx.scene('smoke')"); time.sleep(1.6); pg.evaluate("() => Gfx.post()"); time.sleep(0.8)
                    recs = json.loads(urllib.request.urlopen("http://127.0.0.1:%d/perf" % port, timeout=3).read()).get("records") or []
                    check(any(r.get("platform") == "webos" and r.get("scenes") for r in recs), "%s: GET /perf on the TV's hub has the page's frame record" % app_id, recs[-1:] if recs else recs)
            if app_id.endswith(".oneword"):
                # the hub of this package keeps stories (hub 1.5.0): the page of one
                pg2 = b.new_page()
                r = pg2.goto("http://127.0.0.1:%d/story/abcdef" % port)
                check(r.status == 200 and "/api/stories/" in pg2.content(), "%s: the TV hub serves the story page" % app_id, r.status)
                pg2.close()
            if app_id.endswith(".ultimate"):
                # the TV's own hub makes the room (phones can join), and the remote can play the computer at once
                pg.evaluate("() => { TV.home(); TV.go('lobby'); }"); time.sleep(2)
                check(pg.evaluate("() => !!(Ut.party.state() && Ut.party.state().code) && !!TV.current().root.querySelector('.ut-qr svg')"), "%s: the lobby has a room on the TV hub and a QR code" % app_id)
                pg.evaluate("() => { Ut.cfg.X = 'remote'; Ut.cfg.O = 'easy'; Ut.saveCfg(); Ut.party.changed(); Ut.party.start() && TV.go('game'); }"); time.sleep(2)
                pg.keyboard.press("Enter"); time.sleep(2)
                check(pg.evaluate("() => Ut.party.state().E.moves.length") >= 2, "%s: the remote moves, the computer answers" % app_id, pg.evaluate("() => Ut.party.state().E.moves"))
            if app_id.endswith(".bulls"):
                # the TV's own hub makes the room; a phone over the hub's API sets its code and guesses against the computer
                pg.evaluate("() => { TV.home(); Bc.cfg.mode = 'ai'; Bc.cfg.level = 'easy'; Bc.cfg.seats[0] = 'phone'; Bc.fixSeats(); Bc.saveCfg(); TV.go('lobby'); }"); time.sleep(2)
                code = pg.evaluate("() => Bc.party.state() && Bc.party.state().code")
                check(bool(code) and pg.evaluate("() => !!TV.current().root.querySelector('.bc-qr svg')"), "%s: the lobby has a room on the TV hub and a QR code" % app_id)
                sys.path.insert(0, os.path.join(ROOT, "tools"))
                from perfkit import HubPhone
                hp = HubPhone(port, code, "Anna")
                for _ in range(50):
                    if pg.evaluate("() => Bc.party.state().seats[0].pid"):
                        break
                    time.sleep(0.1)
                pg.evaluate("() => { Bc.party.start() && TV.go('game'); }"); time.sleep(1.5)
                vid = pg.evaluate("(p) => (Bc.party.cur()[p] || {}).id", hp.id)
                hp.event("action", "s:1357", vid); time.sleep(3)
                vid = pg.evaluate("(p) => (Bc.party.cur()[p] || {}).id", hp.id)
                hp.event("action", "g:0246", vid); time.sleep(5)
                st = pg.evaluate("() => { const E = Bc.party.state().E; return [E.locks[0].code, E.sides.map(s => s.rows.length)]; }")
                check(st[0] == "1357" and st[1][0] == 1 and st[1][1] >= 1, "%s: a phone's code and guess through the TV's hub, the computer answers" % app_id, st)
            if app_id.endswith(".balda"):
                # the TV's own hub makes the room; a phone over the hub's API plays a word against the computer
                pg.evaluate("() => { TV.home(); TV.go('lobby'); }"); time.sleep(2)
                code = pg.evaluate("() => Bd.party.state() && Bd.party.state().code")
                check(bool(code) and pg.evaluate("() => !!TV.current().root.querySelector('.bd-qr svg')"), "%s: the lobby has a room on the TV hub and a QR code" % app_id)
                sys.path.insert(0, os.path.join(ROOT, "tools"))
                from perfkit import HubPhone
                hp = HubPhone(port, code, "Anna")
                for _ in range(50):
                    if pg.evaluate("() => Object.keys(Bd.party.state().players).length") == 1:
                        break
                    time.sleep(0.1)
                pg.evaluate("() => { Bd.cfg.seats[0] = 'phone'; Bd.cfg.seats[1] = 'easy'; Bd.saveCfg(); Bd.party.changed(); }"); time.sleep(0.5)
                for _ in range(50):
                    if pg.evaluate("() => Bd.ready(Bd.cfg.dict)"):
                        break
                    time.sleep(0.1)
                pg.evaluate("() => { Bd.party.start() && TV.go('game'); }"); time.sleep(2.5)
                mv = pg.evaluate("() => Balda.pick(Bd.party.state().E, 'hard', {seed: 1})")
                vid = pg.evaluate("(p) => (Bd.party.cur()[p] || {}).id", hp.id)
                hp.event("action", "w:%d:%s:%s" % (mv["c"], mv["l"], ".".join(map(str, mv["path"]))), vid); time.sleep(4)
                st = pg.evaluate("() => { const E = Bd.party.state().E; return [E.moves.length, E.scores]; }")
                check(st[0] >= 2 and st[1][0] == len(mv["w"]), "%s: a phone's word through the TV's hub, the computer answers" % app_id, st)
            if app_id.endswith(".knowme"):
                # the TV's own hub makes the room; two phones over the hub's API play a question of «Party» to its reveal
                pg.evaluate("() => { TV.home(); TV.go('lobby'); }"); time.sleep(2)
                code = pg.evaluate("() => Km.party.state() && Km.party.state().code")
                check(bool(code) and pg.evaluate("() => !!TV.current().root.querySelector('.km-qr svg')"), "%s: the lobby has a room on the TV hub and a QR code" % app_id)
                sys.path.insert(0, os.path.join(ROOT, "tools"))
                from perfkit import HubPhone                  # phones over the hub's HTTP API, with their streams open
                ph = [HubPhone(port, code, n) for n in ("Anna", "Ben")]
                for _ in range(50):
                    if pg.evaluate("() => Object.keys(Km.party.state().players).length") == 2:
                        break
                    time.sleep(0.1)
                pg.evaluate("() => { Km.cfg.mode = 'crowd'; Km.cfg.timer = 0; Km.saveCfg(); Km.party.start() && TV.go('game'); }"); time.sleep(0.5)
                pg.evaluate("() => { const L = Knowme.BANK[LANG].friends.list.filter(q => !q.opts && !q.scale && !q.adult); Km.party.state().E.q = L[0].id; Km.party.revealNow(); }"); time.sleep(1.5)
                cur = pg.evaluate("() => { const c = Km.party.cur(), o = {}; for (const k in c) o[k] = c[k].id; return o; }")
                for hp in ph:
                    hp.event("submit", "Pizza", cur.get(hp.id))
                time.sleep(2.5)
                st = pg.evaluate("() => { const s = Km.party.state().step; return s && s.k === 'reveal' ? s.r.res : null; }")
                check(st and "exact" in st.values(), "%s: two phones answer through the TV's hub, the reveal matches them" % app_id, st)
            if app_id.endswith(".quiz"):
                pg.goto("file://" + os.path.join(a, "app", "index.html")); time.sleep(3)
                pg.keyboard.press("ArrowRight"); time.sleep(0.2); pg.keyboard.press("ArrowLeft"); time.sleep(0.2)
            check(not errs, "%s: no page errors" % app_id, errs)
            pg.screenshot(path=os.path.join(ROOT, "build", "lg", app_id + ".png"))
            pg.close()
        finally:
            if svc: svc.terminate()
    b.close()
print("%d failed" % len(fails))
sys.exit(1 if fails else 0)
