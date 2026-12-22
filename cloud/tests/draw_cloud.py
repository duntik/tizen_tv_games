#!/usr/bin/env python3
"""party/tests/draw_test.py ported to the CLOUD hub (Worker + Durable Object in `wrangler dev`).
TV page with the WebSocket shim unless CLOUD_TV_TRANSPORT=sse; phones on the cloud phone page
(shim included). Snapshot of party/tests/draw_test.py taken 2026-12-22; changes marked "# cloud:".

Original description:
The "draw" view (hub 1.2.0): a TV harness page (file://) + emulated phones drawing with real touch events.

Run:  python3 tests/draw_test.py      (own hub on port 8795; PARTY_TEST_PORT=… to change)

Covers: the draw view's layout, touch strokes relayed live in small batches, the host's copy equal to the phone's and
to the hub's, undo / clear, a view update in the middle of a stroke, a phone reload mid-drawing (strokes come back),
a TV reload (room.sketch), «Готово» with the full drawing for the host, auto-submit when the timer runs out, the
point limit, hub-side validation (bad ops, wrong view type, oversized batch, after submit), a drawing shown on another
phone ("drawing" field) and its size caps, the text view with repeat + clear, persistence of drawings across a hub
restart, no console errors.
"""
import json, os, signal, subprocess, sys, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

CLOUD_TESTS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, CLOUD_TESTS)
from devhub import DevHub
FAMILY = os.path.dirname(os.path.dirname(CLOUD_TESTS))
ROOT = os.path.join(FAMILY, "party")
HERE = os.path.join(ROOT, "tests")
SHIM = os.path.join(FAMILY, "cloud", "client", "party-ws.js")
TV_TRANSPORT = os.environ.get("CLOUD_TV_TRANSPORT", "ws")
TMP = tempfile.mkdtemp(prefix="cloud-draw-")
SHOTS = os.path.join(TMP, "shots")
os.makedirs(SHOTS, exist_ok=True)
PORT = 8860
HUB = "http://127.0.0.1:%d" % PORT
STATE = os.path.join(TMP, "state")
results, console_errors = [], []
SERVER = [None]
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
EXPECTED = ("ERR_CONNECTION_REFUSED", "WebSocket connection to", "ERR_INCOMPLETE_CHUNKED_ENCODING",   # cloud: an SSE stream cut by the hard restart
            "status of 409", "status of 413", "status of 400")


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra and not cond) else ""), flush=True)
    return bool(cond)


def start_server():                              # cloud: wrangler dev, storage kept in STATE
    SERVER[0] = DevHub(PORT, STATE).start()
    return SERVER[0]


def stop_server(sig=signal.SIGTERM):
    if SERVER[0]:
        SERVER[0].stop(kill=(sig == signal.SIGKILL))


def api(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(HUB + path, data=data, method=method, headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8"))
        except Exception:
            return e.code, None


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
    return None


ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"


def enc(*nums):
    return "".join(ABC[v >> 6] + ABC[v & 63] for v in nums)


def main():
    start_server()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        tv_ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        if TV_TRANSPORT == "ws":                  # cloud: the TV build with --hub includes the shim
            tv_ctx.add_init_script(script="window.PARTY_TRANSPORT = 'ws';")
            tv_ctx.add_init_script(path=SHIM)
        tv = tv_ctx.new_page()

        def watch(page, label):
            page.on("console", lambda m: m.type == "error" and not any(x in m.text for x in EXPECTED)
                    and console_errors.append((label, m.text)))
            page.on("pageerror", lambda e: console_errors.append((label, str(e))))
        watch(tv, "tv")
        tv.goto("file://" + os.path.join(HERE, "draw-harness.html") + "?hub=" + HUB)
        code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"), 8)
        check(code, "harness room ready", code)

        phones, cdps, posts = {}, {}, {}

        def join(name):
            ctx = browser.new_context(**IPHONE)
            p = ctx.new_page()
            watch(p, "phone:" + name)
            posts[name] = []
            p.on("request", lambda r: r.method == "POST" and "/event" in r.url and posts[name].append(r.post_data))
            # cloud: with the shim the batches go as WebSocket messages, count those too
            p.on("websocket", lambda ws, name=name: ws.on("framesent", lambda f: '"a":"event"' in str(f) and posts[name].append(f)))
            p.goto(HUB + "/?r=" + code)
            p.fill("#name", name)
            p.tap("#go")
            phones[name] = p
            cdps[name] = ctx.new_cdp_session(p)
            return p

        a = join("Аня")
        b = join("Борис")
        check(wait(lambda: tv.evaluate("H.room.players().length") == 2), "two phones joined")
        ida, idb = tv.evaluate("byName('Аня')"), tv.evaluate("byName('Борис')")

        def send(target, view):
            tv.evaluate("([t, v]) => H.room.send(t, v)", [target, view])

        def update(target, patch):
            tv.evaluate("([t, v]) => H.room.update(t, v)", [target, patch])

        def canvas_box(p):
            return p.evaluate("() => { const r = document.querySelector('.dpaper canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")

        def touch(name, pts, steps_pause=0.012, end=True, start=True):
            cdp = cdps[name]
            if start:
                cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": pts[0][0], "y": pts[0][1]}]})
            for x, y in pts[1:]:
                cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
                time.sleep(steps_pause)
            if end:
                cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

        def path_pts(p, fx0, fy0, fx1, fy1, n=40):
            l, t, w, h = canvas_box(p)
            return [(l + w * (fx0 + (fx1 - fx0) * i / n), t + h * (fy0 + (fy1 - fy0) * i / n)) for i in range(n + 1)]

        def hub_sketch(pid):
            tok = tv.evaluate("JSON.parse(localStorage.getItem('party:host:drawharness')).token")
            st, j = api("GET", "/api/rooms/%s/sketch?token=%s&player=%s" % (code, tok, pid))
            return j.get("sketch") if st == 200 else None

        def host_strokes(pid):
            return tv.evaluate("(id) => (H.strokes[id] || []).map(s => [s.id, s.c, s.w, s.p])", pid)

        # ---------------------------------------------------------------- layout
        send(ida, {"type": "draw", "id": "d1", "header": "Раунд 1", "word": "Снеговик", "paper": "#fffaf0", "score": "120"})
        send(idb, {"type": "text", "id": "g1", "title": "Угадай", "text": "Что рисует Аня?", "repeat": True, "clear": True,
                   "placeholder": "Твой вариант"})
        check(wait(lambda: a.query_selector(".dpaper canvas")), "draw view shows a canvas")
        a.wait_for_timeout(300)
        check(a.inner_text(".dhead .dword") == "Снеговик", "the word is on the artist's phone")
        check(a.eval_on_selector_all(".dpal button", "l => l.length") == 8, "8 colours in the palette by default")
        check(a.eval_on_selector_all(".dtools button", "l => l.length") == 6, "3 sizes + eraser + undo + clear")
        l, t, w, h = canvas_box(a)
        check(abs(w - h) < 2 and w >= 300, "square canvas, at least 300 px wide on an iPhone", (w, h))
        vis = a.evaluate("() => { const b = document.querySelector('.dgo').getBoundingClientRect(); return b.bottom <= innerHeight; }")
        check(vis, "«Готово» fits on the screen without scrolling")
        a.screenshot(path=os.path.join(SHOTS, "40-draw-empty.png"))

        # ---------------------------------------------------------------- live strokes
        n0 = len(posts["Аня"])
        t0 = time.time()
        touch("Аня", path_pts(a, .15, .2, .85, .25, 60))
        a.tap(".dpal button:nth-child(2)")                     # red
        touch("Аня", path_pts(a, .5, .3, .5, .9, 50))
        a.tap(".dtools button:nth-child(3)")                   # thick
        touch("Аня", [(l + w * .3, t + h * .6)])               # a dot
        ok = wait(lambda: len(host_strokes(ida)) == 3, 5)
        check(ok, "three strokes reach the TV live (before «Готово»)", host_strokes(ida))
        reqs = len(posts["Аня"]) - n0
        took = time.time() - t0
        check(1 <= reqs <= 3 + took / 0.14, "113 touch points in %.1f s went in %d batched requests (≤ 1 per 150 ms)" % (took, reqs), reqs)
        hs = host_strokes(ida)
        check(hs[1][1] == "#e53935" and hs[2][2] == 32, "colour and width travel with the stroke", hs)
        check(len(hs[2][3]) == 4, "a tap is a one-point stroke (a dot)", hs[2])
        sk = hub_sketch(ida)
        check(sk and [[s["id"], s["c"], s["w"], s["p"]] for s in sk["strokes"]] == hs, "hub's drawing == TV's drawing")
        npts = sum(len(s[3]) // 4 for s in hs)
        check(sk["points"] == npts and npts > 20, "the hub counts points (%d)" % npts, sk and sk["points"])
        check(tv.evaluate("document.querySelectorAll('#pic path').length") == 3, "Party.ink.svg renders the strokes on the TV")
        check(tv.evaluate("H.resyncs") == 0, "no gaps: rev numbers are consecutive")
        a.screenshot(path=os.path.join(SHOTS, "41-draw-strokes.png"))
        tv.screenshot(path=os.path.join(SHOTS, "42-draw-tv-harness.png"))

        # ---------------------------------------------------------------- undo, clear
        a.tap(".dtools .un")
        check(wait(lambda: len(host_strokes(ida)) == 2), "undo removes the last stroke on the TV")
        a.tap(".dtools .cl")
        check(a.inner_text(".dtools .cl") == "Точно?", "clear asks for a second tap")
        a.wait_for_timeout(200)
        check(len(host_strokes(ida)) == 2, "one tap on clear does nothing yet")
        a.tap(".dtools .cl")
        check(wait(lambda: len(host_strokes(ida)) == 0), "second tap clears the TV copy too")
        check(len(hub_sketch(ida)["strokes"]) == 0, "and the hub's copy")

        # ---------------------------------------------------------------- update mid-stroke
        pts = path_pts(a, .1, .1, .9, .9, 60)
        touch("Аня", pts[:30], end=False)
        update(ida, {"score": "130", "text": "Подсказка: зимний"})
        a.wait_for_timeout(400)
        touch("Аня", pts[29:], start=False)
        check(wait(lambda: len(host_strokes(ida)) == 1), "a view update in the middle of a stroke keeps it one stroke",
              host_strokes(ida))
        n_mid = len(host_strokes(ida)[0][3]) // 4 if host_strokes(ida) else 0
        check(n_mid >= 50, "…and keeps drawing it after the update (%d points)" % n_mid)
        check("зимний" in a.inner_text(".dhead"), "the updated text is shown above the canvas")

        # ---------------------------------------------------------------- phone reload
        touch("Аня", path_pts(a, .2, .8, .8, .8, 30))
        wait(lambda: len(host_strokes(ida)) == 2)
        a.reload()
        check(wait(lambda: a.query_selector(".dpaper canvas"), 8), "after a reload the draw view is back")
        a.wait_for_timeout(400)
        n_local = a.evaluate("() => { const c = document.querySelector('.dpaper canvas'); const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 64) if (d[i + 1] < 200) ink++; return ink; }")
        check(n_local > 50, "the strokes are painted again after the reload", n_local)
        touch("Аня", path_pts(a, .2, .5, .8, .5, 20))
        check(wait(lambda: len(host_strokes(ida)) == 3), "drawing goes on after the reload, no id clash", host_strokes(ida))
        ids_ = [s[0] for s in host_strokes(ida)]
        check(len(set(ids_)) == 3, "stroke ids stay unique", ids_)

        # ---------------------------------------------------------------- TV reload: room.sketch
        tv.reload()
        wait(lambda: tv.evaluate("H.ready.length && H.room.players().length == 2"), 8)
        touch("Аня", path_pts(a, .3, .3, .35, .7, 15))
        check(wait(lambda: len(host_strokes(ida)) == 4, 6), "a reloaded TV notices the gap and fetches the whole drawing",
              host_strokes(ida))
        check(tv.evaluate("H.resyncs") >= 1, "…through room.sketch()")

        # ---------------------------------------------------------------- guesses (text repeat + clear)
        for g in ["снег", "снеговик", "морковка"]:
            b.fill("#view input.input", g)
            b.press("#view input.input", "Enter")
        check(wait(lambda: len([e for e in tv.evaluate("H.events") if e["view_id"] == "g1"]) == 3),
              "three guesses from one text view (repeat + clear)")
        check(b.input_value("#view input.input") == "", "the field is empty after sending")
        chips = b.eval_on_selector_all(".sent span", "l => l.map(x => x.textContent)")
        check(chips[:3] == ["морковка", "снеговик", "снег"], "sent guesses are listed, newest first", chips)
        b.screenshot(path=os.path.join(SHOTS, "43-text-many.png"))

        # ---------------------------------------------------------------- Готово
        n_before = len(host_strokes(ida))
        a.tap(".dgo")
        sub = wait(lambda: tv.evaluate("H.submits.filter(s => s.view_id === 'd1')[0]"), 6)
        check(sub and len(sub["strokes"]) == n_before, "«Готово»: the host gets the whole drawing in the submit event", sub and len(sub["strokes"]))
        check(wait(lambda: "Рисунок отправлен" in a.inner_text("#view")), "the phone says the drawing was sent")
        a.screenshot(path=os.path.join(SHOTS, "44-draw-sent.png"))
        st, j = api("GET", "/api/rooms/%s/host?token=%s" % (code, tv.evaluate("JSON.parse(localStorage.getItem('party:host:drawharness')).token")))
        me = [p for p in j["players"] if p["id"] == ida][0]
        check(me["done"]["value"] == {"strokes": n_before, "points": sub["points"]}, "the hub keeps only a summary as the answer", me["done"])
        creds = a.evaluate("() => JSON.parse(localStorage.getItem('party:room:%s'))" % code)
        st, j = api("POST", "/api/rooms/%s/event" % code, {"id": creds["id"], "key": creds["key"], "view_id": "d1", "type": "draw", "value": {"ops": [["x"]]}})
        check(st == 409, "no more strokes after «Готово» (409)", st)

        # ---------------------------------------------------------------- show the drawing to another phone
        drawing = {"strokes": sub["strokes"], "paper": "#fffaf0"}
        send(idb, {"type": "text", "id": "g2", "title": "Что это?", "text": "Опиши рисунок", "drawing": drawing})
        check(wait(lambda: b.eval_on_selector_all(".inkshow svg path", "l => l.length") == n_before),
              "a text view shows a drawing from the \"drawing\" field")
        b.screenshot(path=os.path.join(SHOTS, "45-text-with-drawing.png"))
        send(idb, {"type": "message", "id": "m1", "title": "Вот что вышло", "drawing": drawing})
        check(wait(lambda: b.query_selector(".msg .inkshow svg")), "a message view shows it too")
        send(idb, {"type": "choice", "id": "c1", "text": "Что это?", "options": ["Снеговик", "Ёлка"], "drawing": drawing})
        check(wait(lambda: b.query_selector(".inkshow svg") and b.query_selector(".opts")), "and a choice view")
        tok = tv.evaluate("JSON.parse(localStorage.getItem('party:host:drawharness')).token")
        big = {"strokes": [{"id": i, "c": "#000000", "w": 6, "p": enc(*([500] * 410))} for i in range(90)]}
        st, j = api("POST", "/api/rooms/%s/send" % code, {"token": tok, "to": idb, "view": {"type": "message", "id": "m2", "drawing": big}})
        check(st == 200, "a 75 KB drawing fits in a view (own cap: 96 KB)", (st, j))
        huge = {"strokes": [{"id": i, "c": "#000000", "w": 6, "p": enc(*([500] * 600))} for i in range(90)]}
        st, j = api("POST", "/api/rooms/%s/send" % code, {"token": tok, "to": idb, "view": {"type": "message", "id": "m3", "drawing": huge}})
        check(st == 413, "a drawing over 96 KB is refused", st)
        st, j = api("POST", "/api/rooms/%s/send" % code, {"token": tok, "to": "all", "view": {"type": "message", "text": "я" * 20000}})
        check(st == 413, "the rest of a view is still capped at 16 KB", st)

        # ---------------------------------------------------------------- hub validation
        send(idb, {"type": "draw", "id": "d2", "timer": {"seconds": 30}, "max_points": 150})
        wait(lambda: b.query_selector(".dpaper canvas"))
        cb = b.evaluate("() => JSON.parse(localStorage.getItem('party:room:%s'))" % code)

        def ev(value, vid="d2", typ="draw"):
            return api("POST", "/api/rooms/%s/event" % code, {"id": cb["id"], "key": cb["key"], "view_id": vid, "type": typ, "value": value})[0]
        check(ev({"ops": [["a", 999, enc(1, 1)]]}) == 400, "append to an unknown stroke -> 400")
        check(ev({"ops": [["n", 900, "red", 6, enc(1, 1)]]}) == 400, "a colour that is not #rrggbb -> 400")
        check(ev({"ops": [["n", 900, "#000000", 6, "ZZZZ"]]}) == 400, "a coordinate over 1023 -> 400")
        check(ev({"ops": [["n", 900, "#000000", 6, enc(1)]]}) == 400, "half a point -> 400")
        check(ev({"ops": [["n", 900, "#000000", 6, enc(1, 1)], ["q"]]}) == 400, "an unknown op rejects the whole batch")
        check(ev({"ops": [["n", 900, "#000000", 6, enc(*([10] * 400))]]}) == 413, "over max_points -> 413")
        check(ev({"ops": [["n", 901, "#000000", 6, "0A" * 9000]]}) == 413, "a batch over 16 KB -> 413")
        check(hub_sketch(idb)["strokes"] == [] or hub_sketch(idb)["view_id"] != "d2", "nothing of the rejected batches was applied")
        check(ev({"ops": [["x"]]}, vid="g2") in (400, 409), "a draw op for a view that is not a draw view is refused")
        # the phone stops at the limit by itself
        lb, tb, wb, hb = canvas_box(b)
        for k in range(4):
            touch("Борис", [(lb + wb * (0.1 + 0.2 * k), tb + hb * (0.05 + 0.9 * i / 60)) for i in range(61)])
        b.wait_for_timeout(500)
        skb = hub_sketch(idb)
        check(skb and skb["view_id"] == "d2" and 100 <= skb["points"] <= 150, "the phone stops at max_points (%s)" % (skb and skb["points"]))
        check(not [x for x in console_errors if "413" in x[1]], "…without the hub having to refuse a batch")

        # ---------------------------------------------------------------- timer: auto-submit
        send(ida, {"type": "draw", "id": "d3", "word": "Ёлка", "timer": {"seconds": 4}})
        wait(lambda: a.query_selector(".dpaper canvas") and "Ёлка" in a.inner_text(".dhead"))
        touch("Аня", path_pts(a, .5, .1, .2, .8, 25))
        sub3 = wait(lambda: tv.evaluate("H.submits.filter(s => s.view_id === 'd3')[0]"), 9)
        check(sub3 and len(sub3["strokes"]) == 1, "when the time runs out the phone hands in what is drawn", sub3)
        check(wait(lambda: "Рисунок отправлен" in a.inner_text("#view") or "Время вышло" in a.inner_text("#view")), "and says so")
        a.screenshot(path=os.path.join(SHOTS, "46-draw-timeup.png"))

        # ---------------------------------------------------------------- persistence across a hub restart
        send(ida, {"type": "draw", "id": "d4", "word": "Кот"})
        wait(lambda: "Кот" in a.inner_text(".dhead"))
        touch("Аня", path_pts(a, .2, .2, .8, .8, 20))
        wait(lambda: hub_sketch(ida) and hub_sketch(ida)["view_id"] == "d4" and hub_sketch(ida)["strokes"])
        time.sleep(6.5)                                   # drawings are written every 5 s
        stop_server(signal.SIGKILL)
        start_server()
        skp = wait(lambda: hub_sketch(ida), 6)
        check(skp and skp["view_id"] == "d4" and len(skp["strokes"]) == 1, "the drawing survives a hard hub restart (state file)", skp)
        a.reload()
        check(wait(lambda: a.query_selector(".dpaper canvas"), 10), "the phone is back on the draw view after the restart")

        # ---------------------------------------------------------------- compatibility
        st, j = api("GET", "/health")
        check(j["version"].startswith("1.2.0"), "hub reports 1.2.0 (cloud: 1.2.0-cloud.N)", j)
        check(str(tv.evaluate("Party.version")).startswith("1.2"), "party.js reports 1.2.x (cloud: party.js is being edited elsewhere)")

        real = [e for e in console_errors]
        check(not real, "no unexpected console errors", real[:5])
        browser.close()
    stop_server()
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("  FAILED: " + l)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    try:
        main()
    finally:
        stop_server()
