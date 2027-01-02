#!/usr/bin/env python3
"""End-to-end test of the 1.2.0 modes with phones: «Где это?» (the phone's map view), «Больше или меньше»,
«По подсказкам», «Соседи» (a repeatable choice), «Блиц» (everyone on their own questions) and two teams.

    python3 tests/test_modes_party.py [ru]            # the Python hub (party/server.py)
    GEO_HUB=cs python3 tests/test_modes_party.py      # the C# hub of the .tpk shell (shell/test HubTest, built)
    GEO_HUB=lg python3 tests/test_modes_party.py      # the Node hub of the LG .ipk (lg/service)

One TV page (keyboard for everything the remote does) and two emulated phones (touch). The only test hook: after
«Start the game» the round is cut to 3 questions (S.qs.slice(0, 3)) so that every mode reaches its podium, and the
blitz minute is ended early — marked TEST HOOK below.
"""
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T

ROOT = Path(__file__).resolve().parent.parent
FAMILY = ROOT.parent
HUBKIND = os.environ.get("GEO_HUB", "py")
PORT = {"py": 8952, "cs": 8953, "lg": 8954}[HUBKIND]
HUB = "http://127.0.0.1:%d" % PORT
LANG, EN, tr = T.LANG, T.EN, T.T
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB + ("&lang=ru" if LANG == "ru" else "")
TMP = tempfile.mkdtemp(prefix="geo-modes-")
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
check = T.check
errors = T.errors


def wait(fn, timeout=8.0, step=0.06):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    return None


def start_hub():
    if HUBKIND == "cs":
        dll = FAMILY / "shell" / "test" / "bin" / "Release" / "net8.0" / "HubTest.dll"
        assert dll.exists(), "build the C# test hub first: dotnet build shell/test -c Release"
        cmd = ["dotnet", str(dll), str(PORT), str(FAMILY / "party"), os.path.join(TMP, "state.json")]
    elif HUBKIND == "lg":
        cmd = ["node", str(FAMILY / "lg" / "service" / "main.js"), "--port", str(PORT), "--res", str(FAMILY / "party"),
               "--state", os.path.join(TMP, "state.json"), "--data", os.path.join(TMP, "data")]
    else:
        os.makedirs(os.path.join(TMP, "packs"), exist_ok=True)
        cmd = [sys.executable, str(FAMILY / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT), "--state", os.path.join(TMP, "state.json"),
               "--packs-dir", os.path.join(TMP, "packs"), "--data-dir", os.path.join(TMP, "data"), "--no-build"]
    p = subprocess.Popen(cmd, stdout=open(os.path.join(TMP, "hub.log"), "a"), stderr=subprocess.STDOUT)
    ok = wait(lambda: urllib.request.urlopen(HUB + "/health", timeout=0.5).status == 200, 15)
    assert ok, "hub did not start (%s)" % os.path.join(TMP, "hub.log")
    return p


def party(tv, expr):
    return tv.evaluate("() => { const P = GeoUI.screens.party, S = P.S; return %s; }" % expr)


def join(browser, code, name):
    ctx = browser.new_context(**IPHONE)
    ph = ctx.new_page()
    ph.on("pageerror", lambda e: errors.append("phone pageerror: " + str(e)))
    ph.goto("%s/?r=%s&l=%s" % (HUB, code, LANG))
    wait(lambda: ph.input_value("#code") == code)
    ph.fill("#name", name)
    ph.tap("#go")
    return ph


def pid(tv, name):
    return tv.evaluate("(n) => GeoUI.screens.party.room.players().filter(p => p.name === n)[0].id", name)


def pick(tv, data_id):
    try:
        T.go_to(tv, data_id)
    except AssertionError:
        # a chip on the second line of a wrapped row (Blitz under Quiz): walk to the first chip of the row, then down
        T.go_to(tv, data_id.split("-")[0] + "-" + {"pmode": "quiz"}.get(data_id.split("-")[0], ""))
        tv.keyboard.press("ArrowDown")
        check(T.focus_id(tv) == data_id, "reached " + data_id)
    tv.keyboard.press("Enter")
    tv.wait_for_timeout(150)


def start(tv, mode, extra=()):
    check(wait(lambda: T.screen(tv) == "party" and party(tv, "P.view") == "lobby", 10), mode + ": lobby")
    pick(tv, "pmode-" + mode)
    check(party(tv, "S.cfg.mode") == mode, mode + ": mode picked with the remote")
    for e in extra:
        pick(tv, e)
    T.layout_ok(tv, mode + " lobby")
    pick(tv, "start")
    check(wait(lambda: party(tv, "S.phase") in ("question", "blitz"), 6), mode + ": the game started")
    # TEST HOOK: a short round, so that the podium comes quickly
    party(tv, "(S.qs = S.cfg.mode === 'blitz' ? S.qs : S.qs.slice(0, 3), P.save(), S.qs.length)")


def wait_asked(tv, qi):
    return wait(lambda: party(tv, "S.phase === 'question' && S.qi === %d && P.started" % qi), 10)


def to_board_and_next(tv, qi, last):
    check(wait(lambda: party(tv, "S.phase") == "reveal", 14), "q%d: reveal" % (qi + 1))
    check(wait(lambda: party(tv, "P.view") == "board", 10), "q%d: scoreboard" % (qi + 1))
    if last:
        check(wait(lambda: party(tv, "S.phase") == "final", 10), "podium")
    else:
        check(wait(lambda: party(tv, "S.qi") == qi + 1, 10), "q%d: next question" % (qi + 1))


def again(tv):
    """«Another round» on the podium: back to the lobby for the next mode"""
    pick(tv, "again")
    check(wait(lambda: party(tv, "P.view") == "lobby", 6), "back in the lobby")


def main():
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080})
            tv = ctx.new_page()
            tv.on("console", lambda m: errors.append(m.text) if (m.type == "error" and "Failed to load resource" not in m.text and "ERR_" not in m.text) else None)
            tv.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            tv.goto(URL)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            tv.evaluate("() => { GeoUI.settings.after = 'now'; GeoUI.saveSettings(); }")
            T.go_to(tv, "party"); tv.keyboard.press("Enter")
            check(wait(lambda: party(tv, "P.view") == "lobby", 10), "the room is open (%s hub)" % HUBKIND)
            code = party(tv, "S.code")
            a, b = tr("Аня", "Anna"), tr("Боря", "Bob")
            pa, pb = join(browser, code, a), join(browser, code, b)
            check(wait(lambda: party(tv, "P.online().length") == 2, 10), "two phones joined")
            ida, idb = pid(tv, a), pid(tv, b)

            print("== «Где это?»: the map view on the phones")
            start(tv, "pin")
            for qi in range(3):
                check(wait_asked(tv, qi), "pin q%d asked" % (qi + 1))
                check(wait(lambda: pa.locator(".mv-box svg").count() == 1 and pb.locator(".mv-box svg").count() == 1, 10), "pin q%d: both phones show the map" % (qi + 1))
                if qi == 0:
                    T.shot(tv, "60-party-pin-question")
                    pa.screenshot(path=str(T.SHOTS / "61-phone-pin.png"))
                # Anna: the right place (projected as the TV does), Bob: somewhere in the corner
                tgt = party(tv, "GeoPlaces.project(S.qs[S.qi].lon, S.qs[S.qi].lat)")
                box = pa.locator(".mv-box").bounding_box()
                xy = pa.evaluate("""([x, y]) => { const svg = document.querySelector('.mv-box svg');
                    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, k = Math.min(r.width / vb.width, r.height / vb.height);
                    return [r.left + (r.width - vb.width * k) / 2 + (x - vb.x) * k, r.top + (r.height - vb.height * k) / 2 + (y - vb.y) * k]; }""", tgt)
                pa.touchscreen.tap(xy[0], xy[1])
                check(wait(lambda: not pa.locator(".mv-go").is_disabled(), 3), "pin q%d: a tap puts the pin, «Here» wakes up" % (qi + 1))
                pa.locator(".mv-go").tap()
                pb.touchscreen.tap(box["x"] + 20, box["y"] + box["height"] - 20)
                pb.locator(".mv-go").tap()
                check(wait(lambda: party(tv, "S.phase") == "reveal", 12), "pin q%d: both pins in -> reveal at once" % (qi + 1))
                da, db = party(tv, "P.deltas['%s']" % ida), party(tv, "P.deltas['%s']" % idb)
                check(da >= 850 and db < da, "pin q%d: the pin on the spot scores (%s), the far one less (%s)" % (qi + 1, da, db))
                check(wait(lambda: pa.locator(".mv-tgt").count() == 1, 6), "pin q%d: the phone shows the right place after the reveal" % (qi + 1))
                if qi == 0:
                    T.shot(tv, "62-party-pin-reveal")
                    pa.screenshot(path=str(T.SHOTS / "63-phone-pin-reveal.png"))
                    check(tr("км", "km") in pa.inner_text("body"), "pin: the phone says how far off it was")
                to_board_and_next(tv, qi, qi == 2)
            check(party(tv, "S.scores['%s'].pts > S.scores['%s'].pts" % (ida, idb)), "pin: the closer player leads")
            again(tv)

            print("== «Больше или меньше» with two teams")
            start(tv, "hilo", ["pteams-2"])
            check(party(tv, "S.teams['%s'] !== S.teams['%s']" % (ida, idb)), "teams: the two players are in different teams")
            for qi in range(3):
                check(wait_asked(tv, qi), "hilo q%d asked" % (qi + 1))
                check(wait(lambda: pa.locator(".opts .btn:not(:disabled)").count() == 2, 8), "hilo q%d: two buttons on the phone" % (qi + 1))
                c = party(tv, "S.qs[S.qi].correct")
                pa.locator(".opts .btn").nth(c).tap(); pb.locator(".opts .btn").nth(1 - c).tap()
                check(wait(lambda: party(tv, "S.phase") == "reveal", 10), "hilo q%d: reveal" % (qi + 1))
                check(party(tv, "P.deltas['%s'] > 100 && P.deltas['%s'] === 0" % (ida, idb)), "hilo q%d: right scores, wrong does not" % (qi + 1))
                if qi == 0:
                    T.shot(tv, "64-party-hilo")
                to_board_and_next(tv, qi, qi == 2)
            T.shot(tv, "65-party-teams-podium")
            check((tr("Синие", "Blue team") in tv.inner_text(".podium") or tr("Золотые", "Gold team") in tv.inner_text(".podium")), "teams: the podium names the winning team")
            again(tv)
            pick(tv, "pteams-0")

            print("== «По подсказкам»")
            start(tv, "clues")
            for qi in range(3):
                check(wait_asked(tv, qi), "clues q%d asked" % (qi + 1))
                check(wait(lambda: pa.locator(".opts .btn:not(:disabled)").count() == 6, 8), "clues q%d: six buttons" % (qi + 1))
                c = party(tv, "S.qs[S.qi].correct")
                if qi == 0:
                    pa.locator(".opts .btn").nth(c).tap()          # right after the first clue
                    tv.wait_for_timeout(5400)                       # Bob waits for the second clue
                    pb.locator(".opts .btn").nth(c).tap()
                else:
                    pa.locator(".opts .btn").nth(c).tap(); pb.locator(".opts .btn").nth((c + 1) % 6).tap()
                check(wait(lambda: party(tv, "S.phase") == "reveal", 12), "clues q%d: reveal" % (qi + 1))
                da, db = party(tv, "P.deltas['%s']" % ida), party(tv, "P.deltas['%s']" % idb)
                if qi == 0:
                    check(da == 450 and 0 < db < da, "clues: the earlier answer is worth more (%s vs %s)" % (da, db))
                    T.shot(tv, "66-party-clues")
                to_board_and_next(tv, qi, qi == 2)
            again(tv)

            print("== «Соседи»: a repeatable choice on the phones")
            start(tv, "nb")
            for qi in range(3):
                check(wait_asked(tv, qi), "nb q%d asked" % (qi + 1))
                check(wait(lambda: pa.locator(".opts .btn").count() == 8, 8), "nb q%d: seven names and «Done»" % (qi + 1))
                right = party(tv, "S.qs[S.qi].right")
                for k in right:
                    pa.locator(".opts .btn").nth(k).tap()
                    check(wait(lambda: pa.locator(".opts .btn").nth(k).inner_text().startswith("✓"), 4), "nb q%d: a tap marks the name" % (qi + 1))
                wrong = [k for k in range(7) if k not in right][0]
                pb.locator(".opts .btn").nth(wrong).tap()
                wait(lambda: pb.locator(".opts .btn").nth(wrong).inner_text().startswith("✓"), 4)
                pa.locator(".opts .btn").nth(7).tap(); pb.locator(".opts .btn").nth(7).tap()
                check(wait(lambda: party(tv, "S.phase") == "reveal", 10), "nb q%d: both handed in -> reveal" % (qi + 1))
                da, db = party(tv, "P.deltas['%s']" % ida), party(tv, "P.deltas['%s']" % idb)
                check(da == 100 * len(right) + 100 and db == 0, "nb q%d: all neighbours +%d, a mistake only 0 (%s / %s)" % (qi + 1, 100 * len(right) + 100, da, db))
                if qi == 0:
                    T.shot(tv, "67-party-neighbours")
                    pa.screenshot(path=str(T.SHOTS / "68-phone-neighbours.png"))
                to_board_and_next(tv, qi, qi == 2)
            again(tv)

            print("== «Блиц»: everyone on their own questions")
            start(tv, "blitz")
            check(wait(lambda: party(tv, "P.view") == "blitz", 6), "blitz: the TV shows the live scores")
            for n in range(5):
                for ph, pl, ok in ((pa, ida, True), (pb, idb, n % 2 == 0)):
                    check(wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() == 4 and party(tv, "P.bq['%s'].i" % pl) == n, 8), "blitz %d: next question on the phone" % n)
                    c = party(tv, "S.qs[P.bq['%s'].i %% S.qs.length].correct" % pl)
                    ph.locator(".opts .btn").nth(c if ok else (c + 1) % 4).tap()
            check(wait(lambda: party(tv, "P.bq['%s'].n === 5 && P.bq['%s'].n === 5" % (ida, idb)), 6), "blitz: five answers each")
            check(party(tv, "S.scores['%s'].right === 5 && S.scores['%s'].right === 3" % (ida, idb)), "blitz: right answers counted per player")
            check(party(tv, "S.scores['%s'].pts === 100 + 110 + 120 + 130 + 140" % ida), "blitz: the streak bonus (600 for five in a row)")
            T.shot(tv, "69-party-blitz")
            pa.screenshot(path=str(T.SHOTS / "70-phone-blitz.png"))
            party(tv, "(P.timer.stop(), P.endBlitz(), 1)")      # TEST HOOK: end the minute now
            check(wait(lambda: party(tv, "S.phase") == "final", 6), "blitz: podium")
            check(a in tv.inner_text(".podium-row"), "blitz: the winner is on the podium")
            check(not errors, "no errors on the TV or the phones", errors[:5])
            browser.close()
    finally:
        if hub.poll() is None:
            hub.terminate()
    print("OK: %d checks passed (%s hub, %s)" % (len(T.passed), HUBKIND, LANG))


if __name__ == "__main__":
    main()
