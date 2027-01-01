#!/usr/bin/env python3
"""The aim view (party 1.8.0) and the hub's "aim" events (hub 1.4.0).

Run:  python3 tests/aim_test.py      (own hub on port 8798; PARTY_TEST_PORT=… to change;
      PARTY_SERVER_CMD="dotnet …/HubTest.dll {port} party {state}" runs it against the C# hub,
      PARTY_SERVER_CMD="node lg/service/main.js --port {port} --res party --state {state}" against the LG hub;
      the local cloud hub: start it with cloud/tests/devhub.py, then PARTY_TEST_PORT=<its port> PARTY_SERVER_CMD="sleep 600")

[1] the wire: an aim position is relayed to the host at once as {t: "aim"} with no seq, is never logged or
    replayed, and is refused when the value is not {x, y} numbers (400 bad_aim), too big (413), on a view that is not
    an aim view (400 bad_type), on an old view (409 stale) or a locked one (409 locked); shots stay ordinary events.
[2] the phone page with the TV harness (party.js onAim): the touch pad moves the crosshair (relative, a fast stroke
    goes further than a slow one), at most ~30 positions a second, one request in flight, the latency phone -> TV,
    a tap and the trigger shoot «fire:x,y» at the crosshair, the clip and the reload, a lock, updates of the same view
    (score, a flash) never interrupt a drag, the gyro: synthetic DeviceMotion / DeviceOrientation events (the
    rotation rate, or only the orientation), the calibration, the switch back to the pad, a shake reloads, no gyro on
    an insecure page, the iOS permission button (granted and denied), Russian texts, onAim missing -> onEvent.
"""
import http.client, json, os, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8798)
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-aim-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def start_server():
    alt = os.environ.get("PARTY_SERVER_CMD")
    if alt:
        cmd = alt.replace("{port}", str(PORT)).replace("{state}", STATE).split()
    else:
        cmd = [sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
               "--state", STATE, "--no-packs"]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            break
        except Exception:
            time.sleep(0.1)
    return p


def wait(fn, timeout=6.0, step=0.05):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    try:
        return fn()
    except Exception:
        return None


def api(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(HUB + path, data=data, method=method, headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except Exception:
            return e.code, {}


class Stream(object):
    """the host's SSE stream, read in a thread"""
    def __init__(self, code, token, since=None, boot=None):
        self.msgs, self.stop = [], False
        q = "/api/rooms/%s/host/stream?token=%s" % (code, token) + ("&since=%d&boot=%s" % (since, boot) if since is not None else "")
        self.conn = http.client.HTTPConnection("127.0.0.1", PORT, timeout=30)
        self.conn.request("GET", q)
        self.resp = self.conn.getresponse()
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        try:
            while not self.stop:
                line = self.resp.readline()
                if not line:
                    break
                line = line.decode("utf-8").strip()
                if line.startswith("data: "):
                    self.msgs.append(json.loads(line[6:]))
        except Exception:
            pass

    def close(self):
        self.stop = True
        try:
            self.conn.sock.shutdown(2)
        except Exception:
            pass
        self.conn.close()


def wire():
    print("\n[1] the wire")
    st, r = api("POST", "/api/rooms", {"game": "aimwire", "title": "Aim", "lang": "en"})
    code, token = r["code"], r["token"]
    st, h = api("GET", "/health")
    check(h.get("version", "") >= "1.4.0" or (h.get("cloud") and h.get("version", "") >= "1.2.0-cloud.2"), "the hub is 1.4.0 or newer (the cloud hub: 1.2.0-cloud.2)", h.get("version"))
    st, j = api("POST", "/api/rooms/%s/join" % code, {"name": "Ann"})
    pid, key = j["id"], j["key"]
    s1 = Stream(code, token)
    wait(lambda: any(m.get("t") == "hello" for m in s1.msgs))
    api("POST", "/api/rooms/%s/send" % code, {"token": token, "to": pid, "view": {"type": "aim", "id": "a1", "repeat": True}})

    def ev(t, value, vid="a1", cid=None):
        b = {"id": pid, "key": key, "view_id": vid, "type": t, "value": value}
        if cid:
            b["cid"] = cid
        return api("POST", "/api/rooms/%s/event" % code, b)

    st, r = ev("aim", {"x": 120, "y": 340, "n": 1})
    check(st == 200 and r.get("ok") and isinstance(r.get("at"), int) and "done" not in r, "an aim position is accepted: {ok, at}", (st, r))
    got = wait(lambda: [m for m in s1.msgs if m.get("t") == "aim"])
    m = got[0] if got else {}
    e = m.get("event", {})
    check(got and "seq" not in m and e.get("player") == pid and e.get("view_id") == "a1" and e.get("type") == "aim" and
          e.get("value") == {"x": 120, "y": 340, "n": 1} and isinstance(e.get("at"), int), "relayed at once as {t: aim, event} without a seq", m)
    for k in range(2, 12):
        ev("aim", {"x": 100 + k, "y": 300.5, "n": k})
    check(wait(lambda: len([m for m in s1.msgs if m.get("t") == "aim"]) == 11), "11 positions, 11 relayed in order",
          [m["event"]["value"]["n"] for m in s1.msgs if m.get("t") == "aim"])
    for bad, why in (({"x": "a", "y": 1}, "a string"), ({"x": 1}, "no y"), ([1, 2], "a list"), (None, "null"),
                     ({"x": True, "y": 2}, "a boolean"), ({"x": 1e9, "y": 2}, "out of range")):
        st, r = ev("aim", bad)
        check(st == 400 and r.get("error") == "bad_aim", "refused: %s -> 400 bad_aim" % why, (st, r))
    st, r = ev("aim", {"x": 1, "y": 2, "pad": "z" * 300})
    check(st == 413 and r.get("error") == "too_large", "a value over 256 bytes -> 413", (st, r))
    st, r = ev("aim", {"x": 1, "y": 2}, vid="old")
    check(st == 409 and r.get("error") == "stale", "an old view -> 409 stale", (st, r))
    st, r = ev("action", "fire:120,340", cid="f1")
    check(st == 200 and r.get("ok"), "a shot is an ordinary action event on a repeat aim view", (st, r))
    st, r = ev("action", "fire:130,340", cid="f2")
    check(st == 200, "and a second one", (st, r))
    shots = wait(lambda: [m for m in s1.msgs if m.get("t") == "event"] if len([m for m in s1.msgs if m.get("t") == "event"]) == 2 else None)
    check(shots and all(isinstance(m.get("seq"), int) for m in shots), "shots are numbered events (seq)", shots)
    api("POST", "/api/rooms/%s/send" % code, {"token": token, "to": pid, "patch": {"locked": True}})
    st, r = ev("aim", {"x": 1, "y": 2})
    check(st == 409 and r.get("error") == "locked", "a locked aim view -> 409 locked", (st, r))
    api("POST", "/api/rooms/%s/send" % code, {"token": token, "to": pid, "view": {"type": "choice", "id": "c1", "options": ["a", "b"]}})
    st, r = ev("aim", {"x": 1, "y": 2}, vid="c1")
    check(st == 400 and r.get("error") == "bad_type", "an aim on a choice view -> 400 bad_type", (st, r))
    boot = h.get("boot")
    s1.close()
    s2 = Stream(code, token, since=0, boot=boot)
    time.sleep(1.2)
    kinds = [m.get("t") for m in s2.msgs]
    rep = [m for m in s2.msgs if m.get("t") == "event"]
    check("hello" in kinds and len(rep) == 2 and "aim" not in kinds, "a reconnecting host gets the 2 shots replayed and no aim", kinds)
    s2.close()
    return code


def drag(page, box, dx, dy, steps, pause_ms):
    x0, y0 = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x0, y0)
    page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(x0 + dx * i / steps, y0 + dy * i / steps)
        if pause_ms:
            page.wait_for_timeout(pause_ms)
    page.mouse.up()


MOTION_JS = """async (a) => {   // a = {n, dt, rate: [alpha, beta, gamma] | null, orient: [alpha, beta, gamma] | null, spin: deg/s of alpha}
  let al = a.orient ? a.orient[0] : 0;
  for (let i = 0; i < a.n; i++) {
    if (a.orient) { al += (a.spin || 0) * a.dt / 1000;
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {alpha: al, beta: a.orient[1], gamma: a.orient[2], absolute: false})); }
    if (a.rate !== null) window.dispatchEvent(new DeviceMotionEvent('devicemotion', {interval: a.dt,
      rotationRate: a.rate ? {alpha: a.rate[0], beta: a.rate[1], gamma: a.rate[2]} : null,
      acceleration: {x: a.shake || 0, y: 0, z: 0}, accelerationIncludingGravity: {x: 0, y: 0, z: 9.81}}));
    await new Promise(r => setTimeout(r, a.dt));
  }
}"""


def phone_flow(browser, tv, code):
    print("\n[2] the phone page: touch pad")
    phones = {}
    for n in ("Ann", "Ben", "Cid"):
        ctx = browser.new_context(**IPHONE)
        if n == "Cid":
            ctx.add_init_script("Object.defineProperty(window, 'isSecureContext', {get: () => false});")
        p = ctx.new_page()
        p.on("console", lambda m, n=n: m.type == "error" and "Failed to load resource" not in m.text and console_errors.append((n, m.text)))
        p.on("pageerror", lambda e, n=n: console_errors.append((n, "PAGEERROR " + str(e))))
        p.goto("%s/?r=%s" % (HUB, code))
        p.fill("#name", n)
        p.tap("#go")
        phones[n] = p
    check(wait(lambda: tv.evaluate("H.joins.length") == 3), "3 phones joined", tv.evaluate("H.joins"))
    ids = {n: tv.evaluate("byName(%s)" % json.dumps(n)) for n in phones}

    def send(to, view):
        tv.evaluate("(a) => H.room.send(a[0], a[1])", [to, view])

    def update(to, patch):
        tv.evaluate("(a) => H.room.update(a[0], a[1])", [to, patch])

    def aims(n, since=0):
        return [a for a in tv.evaluate("H.aims") if a["name"] == n and a["got"] >= since]

    def acts(n, since=0):
        return [e["value"] for e in tv.evaluate("H.events") if e["name"] == n and e["got"] >= since and e["type"] == "action"]

    def now_ms():
        return tv.evaluate("Date.now()")

    def pos(p):
        return p.evaluate("() => { const A = window.__partyAim.ctl(); return A ? [A.x, A.y] : null; }")

    view = {"type": "aim", "id": "r1", "repeat": True, "title": "Round 1 · Ducks", "text": "Shoot the ducks, spare the doves",
            "color": "#3b82f6", "clip": 6, "reload_ms": 700, "fire_ms": 150, "aspect": 16 / 9, "button": "Fire!"}
    for n in phones:
        v = dict(view)
        v["color"] = {"Ann": "#e5484d", "Ben": "#3b82f6", "Cid": "#1fa85c"}[n]
        send(ids[n], v)
    A = phones["Ann"]
    check(wait(lambda: A.locator(".av-pad").count() == 1 and A.locator(".av-fire").count() == 1), "the aim view: a pad and a trigger")
    check(wait(lambda: A.evaluate("window.__partyAim.gyro().state") in ("none", "ask"), 4), "no sensor events in a desktop browser: gyro «none» (or «ask» where a permission API exists)", A.evaluate("window.__partyAim.gyro().state"))
    check(A.locator(".av-m.on").text_content() == "Touchpad", "auto mode without a gyro: the touchpad")
    check(wait(lambda: "mode:pad" in acts("Ann")), "the phone tells the TV its mode: mode:pad", acts("Ann"))
    check(A.locator(".av-ammo i.on").count() == 6, "6 rounds in the clip")
    fit = A.evaluate("() => { const b = document.querySelector('.av-fire').getBoundingClientRect(); return b.bottom <= innerHeight && b.height >= 70; }")
    check(fit, "the trigger fits on a 390×844 phone, at least 70 px tall")
    A.wait_for_timeout(300)
    A.screenshot(path=os.path.join(SHOTS, "a1-aim-pad.png"))
    pad = A.locator(".av-pad").bounding_box()
    x0 = pos(A)
    t0 = now_ms()
    drag(A, pad, 60, 0, 20, 25)                 # slow: 60 px in 0.5 s
    x1 = pos(A)
    slow = x1[0] - x0[0]
    check(slow > 40 and abs(x1[1] - x0[1]) < 2, "a slow stroke to the right moves the crosshair right", (x0, x1))
    check(wait(lambda: aims("Ann", t0) and aims("Ann", t0)[-1]["value"]["x"] == round(x1[0])), "the TV gets the final position", aims("Ann", t0)[-1:])
    x1 = pos(A)
    drag(A, pad, -60, 0, 3, 8)                  # fast: the same 60 px in ~25 ms
    x2 = pos(A)
    fast = x1[0] - x2[0]
    check(fast > slow * 1.5, "a fast stroke of the same length goes further (acceleration): %.0f vs %.0f" % (fast, slow), (slow, fast))
    # a long continuous drag: the rate of aim events and the latency
    A.evaluate("() => { const A = window.__partyAim.ctl(); A.sent0 = A.sent; A.acks0 = A.acks; }")
    t0 = now_ms()
    b = pad
    cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    A.mouse.move(cx - 100, cy)
    A.mouse.down()
    t_start = time.time()
    k = 0
    while time.time() - t_start < 1.5:
        k += 1
        A.mouse.move(cx - 100 + (k * 7) % 200, cy + ((k * 5) % 60) - 30)
        A.wait_for_timeout(8)
    A.mouse.up()
    dur = time.time() - t_start
    A.wait_for_timeout(300)
    got = aims("Ann", t0)
    rate = len(got) / dur
    check(12 <= rate <= 34, "a continuous drag sends about 30 positions a second (%.1f/s)" % rate, rate)
    sent = A.evaluate("() => { const A = window.__partyAim.ctl(); return [A.sent - A.sent0, A.acks - A.acks0, Math.round(A.rtt)]; }")
    check(abs(sent[0] - sent[1]) <= 1 and abs(sent[0] - len(got)) <= 1, "every position sent was answered and relayed (%d sent, %d on the TV)" % (sent[0], len(got)), sent)
    lat = [a["got"] - a["at"] for a in got]
    avg = sum(lat) / max(1, len(lat))
    check(avg < 50 and sent[2] < 50, "latency: hub -> TV %.1f ms on average, phone round trip %d ms (both under 50 ms)" % (avg, sent[2]), (avg, sent[2]))
    ns = [a["value"]["n"] for a in got]
    check(ns == sorted(ns), "positions arrive in order (n rises)")
    print("    %d positions in %.2f s (%.1f/s), hub->TV %.1f ms, phone RTT %d ms" % (len(got), dur, rate, avg, sent[2]))

    print("\n[3] shots, the clip, the reload, the lock")
    t0 = now_ms()
    p0 = pos(A)
    A.mouse.click(pad["x"] + 30, pad["y"] + 30)   # a tap on the pad shoots where the crosshair is
    check(wait(lambda: acts("Ann", t0)), "a tap on the pad shoots")
    check(acts("Ann", t0)[:1] == ["fire:%d,%d" % (round(p0[0]), round(p0[1]))], "«fire:x,y» at the crosshair", (acts("Ann", t0), p0))
    fire = A.locator(".av-fire")
    for i in range(5):
        A.wait_for_timeout(170)
        fire.dispatch_event("pointerdown")
    check(wait(lambda: len([v for v in acts("Ann", t0) if v.startswith("fire:")]) == 6), "five more with the trigger: 6 shots", acts("Ann", t0))
    check(A.locator(".av-ammo i.on").count() == 0 and "Empty" in fire.text_content(), "the clip is empty: «Empty! Reload»", fire.text_content())
    A.screenshot(path=os.path.join(SHOTS, "a2-aim-empty.png"))
    A.wait_for_timeout(170)
    fire.dispatch_event("pointerdown")
    check(wait(lambda: acts("Ann", t0)[-1:] == ["reload"]), "the trigger on an empty clip reloads: «reload»", acts("Ann", t0)[-2:])
    check(len([v for v in acts("Ann", t0) if v.startswith("fire:")]) == 6, "no seventh shot")
    check(wait(lambda: A.locator(".av-ammo i.on").count() == 6, 2), "after reload_ms the clip is full again")
    # quick presses: the fire_ms limit
    t1 = now_ms()
    fire.dispatch_event("pointerdown"); fire.dispatch_event("pointerdown"); fire.dispatch_event("pointerdown")
    A.wait_for_timeout(400)
    check(len(acts("Ann", t1)) == 1, "three presses within 150 ms: one shot", acts("Ann", t1))
    # updates of the same view keep the pad and a drag going
    A.evaluate("() => { document.querySelector('.av-pad').__mark = 7; }")
    A.mouse.move(cx, cy); A.mouse.down()
    t2 = now_ms()
    update(ids["Ann"], {"score": "1 250", "note": "Combo ×3", "flash": {"n": 1, "kind": "hit", "text": "+300"}})
    check(wait(lambda: A.locator(".av-pop").count() == 1 and "+300" in A.locator(".av-pop").inner_text()), "a flash from the TV pops up on the phone («+300»)")
    for k in range(10):
        A.mouse.move(cx + k * 6, cy); A.wait_for_timeout(20)
    A.mouse.up()
    check(A.evaluate("() => document.querySelector('.av-pad').__mark === 7"), "an update of the same view keeps the pad (the same element)")
    check(wait(lambda: len(aims("Ann", t2)) >= 2), "the drag went on through the update", len(aims("Ann", t2)))
    check("Combo" in A.locator(".av-note").inner_text() and "1 250" in A.locator("#score").inner_text(), "the note and the score are shown")
    A.wait_for_timeout(500)
    A.screenshot(path=os.path.join(SHOTS, "a3-aim-score.png"))
    update(ids["Ann"], {"locked": True, "lock_text": "Paused on the TV"})
    check(wait(lambda: A.locator(".av-lock").count() == 1 and "Paused" in A.locator(".av-lock").inner_text()), "locked: «Paused on the TV» over the pad")
    t3 = now_ms()
    drag(A, pad, 80, 0, 8, 20)
    fire.dispatch_event("pointerdown")
    A.wait_for_timeout(400)
    check(not aims("Ann", t3) and not acts("Ann", t3), "locked: no positions, no shots")
    update(ids["Ann"], {"locked": None})
    check(wait(lambda: A.locator(".av-lock").count() == 0), "unlocked")
    t4 = now_ms()
    drag(A, pad, 40, 20, 8, 20)
    check(wait(lambda: aims("Ann", t4)), "aiming works again after the lock")
    # a new round: a new view id -> a full clip, the crosshair stays where it was
    p5 = pos(A)
    v2 = dict(view); v2["id"] = "r2"; v2["color"] = "#e5484d"; v2["title"] = "Round 2 · Clay"
    send(ids["Ann"], v2)
    check(wait(lambda: A.locator(".av-prompt .kicker").text_content() == "Round 2 · Clay"), "round 2: a new aim view")
    check(pos(A) == p5 and A.locator(".av-ammo i.on").count() == 6, "the crosshair stays put, the clip is full", (pos(A), p5, A.locator(".av-ammo i.on").count()))

    print("\n[4] the gyro (synthetic sensor events)")
    B = phones["Ben"]
    check(wait(lambda: B.locator(".av-pad").count() == 1), "Ben has the aim view")
    B.evaluate(MOTION_JS, {"n": 6, "dt": 16, "rate": [0, 0, 0], "orient": [0, 0, 0]})
    check(wait(lambda: B.evaluate("window.__partyAim.gyro().state") == "on", 3), "sensor events arrive: gyro «on»", B.evaluate("window.__partyAim.gyro().state"))
    check(wait(lambda: B.locator(".av-m.on").text_content() == "Gyro"), "auto mode switches to the gyro")
    check(wait(lambda: B.locator(".av-cal").count() == 1), "first the calibration: «Point the phone at the middle of the TV»")
    B.wait_for_timeout(200)
    B.screenshot(path=os.path.join(SHOTS, "a4-aim-calibrate.png"))
    B.locator(".av-cal .btn").tap()
    check(wait(lambda: B.locator(".av-cal").count() == 0) and pos(B) == [500, 282], "«Done» centres the crosshair", pos(B))
    check(wait(lambda: "mode:gyro" in acts("Ben")), "the TV hears mode:gyro", acts("Ben"))
    t0 = now_ms()
    B.evaluate(MOTION_JS, {"n": 30, "dt": 16, "rate": [30, 0, 0], "orient": [0, 0, 0]})   # phone flat, turning left 30°/s for ~0.5 s
    B.evaluate(MOTION_JS, {"n": 10, "dt": 16, "rate": [0, 0, 0], "orient": [0, 0, 0]})
    pb = pos(B)
    check(pb[0] < 330 and abs(pb[1] - 282) < 3, "turning left moves the crosshair left (x %.0f)" % pb[0], pb)
    check(wait(lambda: aims("Ben", t0) and aims("Ben", t0)[-1]["value"]["x"] < 340), "the TV follows", aims("Ben", t0)[-1:])
    B.evaluate(MOTION_JS, {"n": 30, "dt": 16, "rate": [0, 20, 0], "orient": [0, 0, 0]})   # tilting the top up
    B.evaluate(MOTION_JS, {"n": 10, "dt": 16, "rate": [0, 0, 0], "orient": [0, 0, 0]})
    pc = pos(B)
    check(pc[1] < 200, "tilting the top up raises the crosshair (y %.0f)" % pc[1], pc)
    B.evaluate(MOTION_JS, {"n": 30, "dt": 16, "rate": [0, 0, 0.4], "orient": [0, 0, 0]})    # gyro noise under the dead zone
    check(abs(pos(B)[0] - pc[0]) < 2, "a tiny drift (0.4°/s) does not move it")
    # held upright like a camera (beta 90): a turn to the right is around the device's y axis
    B.evaluate(MOTION_JS, {"n": 25, "dt": 16, "rate": [0, 0, -30], "orient": [0, 90, 0]})
    B.evaluate(MOTION_JS, {"n": 10, "dt": 16, "rate": [0, 0, 0], "orient": [0, 90, 0]})
    pd = pos(B)
    check(pd[0] > pc[0] + 150, "held upright, turning right moves it right (x %.0f -> %.0f)" % (pc[0], pd[0]), (pc, pd))
    B.locator(".av-b").first.tap()           # «Centre»
    check(pos(B) == [500, 282], "«Centre» puts it back in the middle", pos(B))
    t1 = now_ms()
    B.locator(".av-pad").tap()
    check(wait(lambda: [v for v in acts("Ben", t1) if v.startswith("fire:")] == ["fire:500,282"]), "in gyro mode a tap anywhere on the pad shoots", acts("Ben", t1))
    B.wait_for_timeout(200)
    B.screenshot(path=os.path.join(SHOTS, "a5-aim-gyro.png"))
    for i in range(5):
        B.wait_for_timeout(170)
        B.locator(".av-fire").dispatch_event("pointerdown")
    B.wait_for_timeout(200)
    t2 = now_ms()
    B.evaluate(MOTION_JS, {"n": 2, "dt": 200, "rate": [0, 0, 0], "orient": [0, 0, 0], "shake": 26})
    check(wait(lambda: "reload" in acts("Ben", t2)), "a shake reloads", acts("Ben", t2))
    B.locator(".av-m").first.tap()           # back to the pad
    check(wait(lambda: B.locator(".av-m.on").text_content() == "Touchpad") and wait(lambda: "mode:pad" in acts("Ben", t2)), "switched back to the touchpad: mode:pad")
    check(B.evaluate("JSON.parse(localStorage.getItem('party:aim:mode'))") == "pad", "the choice is remembered on the phone")
    B.locator(".av-m").nth(1).tap()
    check(wait(lambda: B.locator(".av-m.on").text_content() == "Gyro"), "and to the gyro again by hand")
    # the orientation alone (no rotationRate): the turn comes from the change of alpha
    C2 = browser.new_context(**IPHONE)
    D = C2.new_page()
    D.goto("%s/?r=%s" % (HUB, code))
    D.fill("#name", "Dee"); D.tap("#go")
    wait(lambda: tv.evaluate("byName('Dee')"))
    did = tv.evaluate("byName('Dee')")
    v3 = dict(view); v3["id"] = "r1d"
    send(did, v3)
    wait(lambda: D.locator(".av-pad").count() == 1)
    D.evaluate(MOTION_JS, {"n": 5, "dt": 16, "rate": None, "orient": [10, 0, 0]})
    check(wait(lambda: D.evaluate("window.__partyAim.gyro().state") == "on", 3) and wait(lambda: D.locator(".av-cal").count() == 1), "orientation events only: gyro on, calibration")
    D.locator(".av-cal .btn").tap()
    D.evaluate(MOTION_JS, {"n": 30, "dt": 16, "rate": None, "orient": [10, 0, 0], "spin": 30})
    D.evaluate(MOTION_JS, {"n": 8, "dt": 16, "rate": None, "orient": [25, 0, 0]})
    pdd = D.evaluate("() => window.__partyAim.ctl().x")
    check(pdd < 360, "a growing alpha (turning left) moves the crosshair left without a rotationRate (x %.0f)" % pdd, pdd)
    C2.close()

    print("\n[5] no gyro on an insecure page; the iOS permission button")
    Cc = phones["Cid"]
    check(wait(lambda: Cc.locator(".av-pad").count() == 1), "Cid has the aim view", Cc.inner_text("body")[:200])
    check(Cc.evaluate("window.__partyAim.gyro().state") == "insecure" and Cc.locator(".av-m.no").count() == 1, "http (not a secure context): the gyro is crossed out")
    Cc.locator(".av-m").nth(1).tap()
    check(wait(lambda: "https" in Cc.evaluate("document.getElementById('toast').textContent")), "tapping it says why (https only)", Cc.evaluate("document.getElementById('toast').textContent"))
    check(Cc.locator(".av-m.on").text_content() == "Touchpad", "the touchpad stays")
    for answer in ("granted", "denied"):
        ctx = browser.new_context(**IPHONE)
        ctx.add_init_script("DeviceMotionEvent.requestPermission = () => { window.__asked = (window.__asked || 0) + 1; return Promise.resolve(%s); };"
                            "DeviceOrientationEvent.requestPermission = () => Promise.resolve(%s);" % (json.dumps(answer), json.dumps(answer)))
        P = ctx.new_page()
        P.goto("%s/?r=%s" % (HUB, code))
        nm = "Ios" + answer[0]
        P.fill("#name", nm); P.tap("#go")
        wait(lambda: tv.evaluate("byName(%s)" % json.dumps(nm)))
        v4 = dict(view); v4["id"] = "r1" + answer[0]
        send(tv.evaluate("byName(%s)" % json.dumps(nm)), v4)
        check(wait(lambda: P.locator(".av-ask").count() == 1, 4), "iOS (%s): «Turn on the gyro» on the pad, nothing asked yet" % answer)
        check(P.evaluate("window.__asked || 0") == 0, "iOS (%s): no prompt without a tap" % answer)
        if answer == "granted":
            P.wait_for_timeout(200)
            P.screenshot(path=os.path.join(SHOTS, "a6-aim-ios-ask.png"))
        P.locator(".av-ask").tap()
        if answer == "granted":
            P.evaluate(MOTION_JS, {"n": 6, "dt": 16, "rate": [0, 0, 0], "orient": [0, 0, 0]})
            check(wait(lambda: P.locator(".av-m.on").text_content() == "Gyro") and P.evaluate("window.__asked") == 1, "granted: the gyro is on after one tap")
        else:
            check(wait(lambda: "denied" in P.evaluate("document.getElementById('toast').textContent")) and P.locator(".av-m.on").text_content() == "Touchpad",
                  "denied: a toast says so, the touchpad stays")
        ctx.close()


def russian(browser):
    print("\n[6] Russian texts; onAim missing -> onEvent")
    tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
    tv.goto("file://" + os.path.join(HERE, "aim-harness.html") + "?hub=" + HUB + "&lang=ru&noaim=1")
    code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
    p = browser.new_context(**IPHONE).new_page()
    p.on("pageerror", lambda e: console_errors.append(("ru", "PAGEERROR " + str(e))))
    p.goto("%s/?r=%s&l=ru" % (HUB, code))           # as in the TV's QR link
    p.fill("#name", "Аня"); p.tap("#go")
    wait(lambda: tv.evaluate("H.joins.length") == 1)
    tv.evaluate("H.room.send(byName('Аня'), {type: 'aim', id: 'ru1', repeat: true, clip: 5, title: 'Раунд 1'})")
    check(wait(lambda: p.locator(".av-fire").count() == 1), "the aim view in Russian")
    body = p.text_content("#view")
    check(all(w in body for w in ("Тачпад", "Гироскоп", "Центр", "Огонь!", "Перезарядка")), "Тачпад · Гироскоп · Центр · Огонь! · Перезарядка", body)
    p.wait_for_timeout(300)
    p.screenshot(path=os.path.join(SHOTS, "a7-aim-ru.png"))
    pad = p.locator(".av-pad").bounding_box()
    drag(p, pad, 50, 0, 10, 20)
    evs = wait(lambda: [e for e in tv.evaluate("H.events") if e["type"] == "aim"])
    check(evs and isinstance(evs[0]["value"], dict) and "x" in evs[0]["value"], "without onAim the positions come to onEvent (type aim)", tv.evaluate("H.events")[:3])


def maths(page):
    print("\n[7] the maths (window.__partyAim.math)")
    r = page.evaluate("""() => { const M = window.__partyAim.math, out = {};
      const near = (a, b, e) => a.every((x, i) => Math.abs(x - b[i]) < (e || 1e-6));
      out.upFlat = near(M.up(0, 0), [0, 0, 1]); out.upTall = near(M.up(90, 0), [0, 1, 0]); out.upSide = near(M.up(0, 90), [-1, 0, 0]);
      out.right0 = near(M.right(M.up(0, 0), 0), [1, 0, 0]); out.right90 = near(M.right(M.up(0, 0), 90), [0, -1, 0]);
      out.rightTilt = near(M.right(M.up(30, 0), 0), [1, 0, 0]);
      /* omega from two orientations = the rotation rate that made them (alpha +30°/s for 0.1 s, phone tilted) */
      const w = M.omega(M.rotm(10, 40, 5), M.rotm(13, 40, 5), 0.1);
      const u = M.up(40, 5); out.yaw = Math.abs(M.rates(w, u, M.right(u, 0))[0] - 30) < 0.5;
      const w2 = M.omega(M.rotm(0, 20, 0), M.rotm(0, 22, 0), 0.1); out.pitch = near(w2, [20, 0, 0], 0.05);
      out.accel = M.accel(0) === 1 && M.accel(0.5) > M.accel(0.2) && M.accel(100) === 3.2;
      out.dead = M.dead(0.5, 0.7) === 0 && Math.abs(M.dead(2, 0.7) - 1.3) < 1e-9 && Math.abs(M.dead(-2, 0.7) + 1.3) < 1e-9;
      /* the One Euro filter: jitter of ±4 around 500 is damped, a step of 300 is followed within 0.3 s */
      const f = new M.Euro(1.2, 0.012, 1); let t = 0, y = 0, dev = 0;
      for (let i = 0; i < 120; i++) { t += 1 / 60; y = f.filter(500 + (i % 2 ? 4 : -4), t); if (i > 30) dev = Math.max(dev, Math.abs(y - 500)); }
      out.jitter = dev < 2.5; out.dev = dev;
      for (let i = 0; i < 18; i++) { t += 1 / 60; y = f.filter(800, t); }
      out.step = y > 760; out.stepY = y;
      return out; }""")
    check(r["upFlat"] and r["upTall"] and r["upSide"], "«up» from beta / gamma: flat, upright, on its side", r)
    check(r["right0"] and r["right90"] and r["rightTilt"], "the screen's right axis, also with the page turned 90° and the phone tilted", r)
    check(r["yaw"] and r["pitch"], "omega from two orientations gives back the rotation rate (yaw 30°/s, pitch 20°/s)", r)
    check(r["accel"] and r["dead"], "the pad's acceleration curve and the dead zone", r)
    check(r["jitter"] and r["step"], "One Euro: jitter ±4 -> ±%.1f, a 300 step followed to %.0f in 0.3 s" % (r["dev"], r["stepY"]), r)


def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv = start_server()
    try:
        code = wire()
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
            tv.on("pageerror", lambda e: console_errors.append(("tv", "PAGEERROR " + str(e))))
            tv.goto("file://" + os.path.join(HERE, "aim-harness.html") + "?hub=" + HUB + "&lang=en")
            code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
            check(code and tv.evaluate("Party.version") >= "1.8.0", "party.js 1.8.0: a room", code)
            phone_flow(browser, tv, code)
            russian(browser)
            p = browser.new_context(**IPHONE).new_page()
            p.goto(HUB + "/")
            maths(p)
            browser.close()
    finally:
        srv.terminate()
        try:
            srv.wait(3)
        except Exception:
            srv.kill()
    for n, t in console_errors:
        print("  console error [%s]: %s" % (n, t))
    check(not console_errors, "no errors on the phones or the TV")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
