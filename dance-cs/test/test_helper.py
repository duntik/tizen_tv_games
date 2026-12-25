#!/usr/bin/env python3
"""Checks res/tvd.js (the page helper) and res/diag.html (the browser check) in headless Chromium.

    python3 dance-cs/test/test_helper.py

The helper is injected the way the app does it (a script evaluated in the page), into small invented
pages served from 127.0.0.1 — NOT the real justdancenow.com, whose markup we have not seen. Keys are
pressed with Playwright's keyboard (trusted events, like the TV's remote keys reaching the WebView).
Chromium runs with the default "user gesture required" autoplay policy, so the sound fallback is exercised.
"""
import http.server
import json
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
HELPER = (ROOT / "res" / "tvd.js").read_text(encoding="utf-8")
DIAG = (ROOT / "res" / "diag.html").read_text(encoding="utf-8")

ROOM_PAGE = """<!doctype html><html><head><meta charset=utf-8><style>
body{margin:0;background:#222;color:#fff;font:20px sans-serif;width:1920px;height:1080px}
#room{position:absolute;left:30px;top:20px} #room b{font-size:64px} button{font-size:28px;margin:10px;padding:10px 30px}
#menu{position:absolute;left:600px;top:400px} .modal{position:fixed;left:700px;top:200px;width:500px;height:300px;background:#444;z-index:5}
</style></head><body>
<div id=room><span>Dance Room</span><br><b class=room-code>48 215</b></div>
<div id=menu><button id=b1 onclick="clicks.push('b1')">Play</button><button id=b2 onclick="clicks.push('b2')">Shop</button><br>
<button id=b3 onclick="clicks.push('b3');startSong()">Start song</button>
<a id=ext href="https://example.com/app">Get the app</a></div>
<div class=modal role=dialog id=dlg><p>Cookies?</p><button aria-label=Close onclick="this.parentNode.remove();clicks.push('closed')">×</button></div>
<script>
window.clicks=[];
function tone(){var r=8000,n=r/4,b=new ArrayBuffer(44+n*2),d=new DataView(b);function s(o,t){for(var j=0;j<t.length;j++)d.setUint8(o+j,t.charCodeAt(j))}
s(0,'RIFF');d.setUint32(4,36+n*2,true);s(8,'WAVE');s(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,r,true);
d.setUint32(28,r*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,n*2,true);
for(var i=0;i<n;i++)d.setInt16(44+i*2,Math.sin(i/4)*3000,true);return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
window.song=new Audio(tone()); song.loop=true;
window.songResult='';
function startSong(){ song.play().then(function(){songResult='ok';},function(e){songResult='fail '+e.name;
  var d=document.createElement('div');d.textContent='Oops! Unable to start the song.';document.body.appendChild(d);}); }
</script></body></html>"""

CANVAS_PAGE = """<!doctype html><html><body style="margin:0"><canvas id=c width=1920 height=1080></canvas><script>
window.hits=[]; document.getElementById('c').addEventListener('click',function(e){hits.push([e.clientX,e.clientY]);});
</script></body></html>"""

posted = {}


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, ctype="text/html; charset=utf-8"):
        b = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/room":
            self._send(ROOM_PAGE)
        elif p == "/canvas":
            self._send(CANVAS_PAGE)
        elif p == "/diag.html":
            self._send(DIAG)
        else:
            self.send_error(404)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        posted[self.path] = self.rfile.read(n).decode("utf-8")
        self._send("{}", "application/json")


fails = []
count = [0]


def check(ok, what):
    count[0] += 1
    if not ok:
        fails.append(what)
        print("FAIL", what)


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % srv.server_port
    cfg = {"lang": "en", "remote": "auto", "agent": "desktop", "platform": "Win32", "version": "1.0.0"}
    js = HELPER.replace("__CFG__", json.dumps(cfg))

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=user-gesture-required"])
        ctx = b.new_context(viewport={"width": 1920, "height": 1080})
        # the app's bridge object: window.tvd.postMessage (kept inside the page: a Playwright binding
        # would hand the page a user gesture and spoil the autoplay checks)
        bridge = "window.__msgs=[];window.tvd={postMessage:function(m){window.__msgs.push(String(m));}};"
        ctx.add_init_script(bridge)
        pg = ctx.new_page()

        def ev(page, expr):
            """Like the app's EvaluateJavaScript: no user gesture (Playwright's evaluate would grant one)."""
            cdp = page.context.new_cdp_session(page)
            r = cdp.send("Runtime.evaluate", {"expression": expr, "userGesture": False, "returnByValue": True, "awaitPromise": True})
            cdp.detach()
            return r.get("result", {}).get("value")

        def msgs_of(page):
            return json.loads(ev(page, "JSON.stringify(window.__msgs||[])") or "[]")

        def wait_msg(prefix, ms=4000, page=None):
            page = page or cur_page[0]
            for _ in range(ms // 100):
                for m in msgs_of(page):
                    if m.startswith(prefix):
                        return m
                page.wait_for_timeout(100)
            return None
        cur_page = [pg]

        pg.goto(base + "/room")
        # play() without a gesture is refused here (policy) — check the page itself first
        check(ev(pg, "song.play().then(()=> 'ok', e => e.name)") == "NotAllowedError", "mock: autoplay refused without a gesture")
        check(ev(pg, js) == "new", "inject: first time")
        check(ev(pg, js) == "already", "inject: second time is a no-op")
        check(pg.evaluate("navigator.platform") == "Win32", "platform agrees with the user agent")
        check(wait_msg("room:") == "room:48215", "room number found: %s" % wait_msg("room:"))

        # Back with a site dialog open closes it
        check(pg.evaluate("__tvd.back()") == "dialog", "Back closes the site dialog")
        check(pg.evaluate("clicks.indexOf('closed') >= 0"), "dialog close button clicked")
        check(pg.evaluate("__tvd.back()") == "none", "Back with nothing open = app menu")

        # remote: the first arrow shows the frame, arrows move, OK clicks
        pg.keyboard.press("ArrowDown")
        pg.wait_for_timeout(250)
        pg.evaluate("window.__frame = () => { var r=[...document.querySelectorAll('div')].find(d=>d.style.border&&d.style.border.indexOf('5px solid')===0&&d.style.borderRadius==='12px'); return r && r.style.display==='block' ? r.getBoundingClientRect() : null; }")
        check(pg.evaluate("__frame()") is not None, "frame visible after the first arrow")
        # walk to "Start song": from the first element, Down/Right until the frame is over b3
        for _ in range(8):
            over = pg.evaluate("(() => { var f=__frame(); var r=document.getElementById('b3').getBoundingClientRect(); return f && Math.abs(f.left+8-r.left)<3 && Math.abs(f.top+8-r.top)<3; })()")
            if over:
                break
            pg.keyboard.press("ArrowDown")
            pg.wait_for_timeout(250)
        check(over, "frame reached the Start song button")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(300)
        check(pg.evaluate("clicks.indexOf('b3') >= 0"), "OK clicked the button")
        check(ev(pg, "songResult") == "ok", "song started after OK (real key = user gesture): %s" % ev(pg, "songResult"))
        check(pg.evaluate("__tvd.back()") == "ui", "Back hides the frame first")

        # external link is blocked with a message
        pg.evaluate("document.getElementById('ext').click()")
        check(wait_msg("ext:") == "ext:example.com", "external link blocked")
        check(pg.url.startswith(base), "still on the page")

        # forwarded keys: used only if the page did not get the key itself
        pg.evaluate("__tvd.back()")
        pg.keyboard.press("ArrowRight")
        pg.evaluate("__tvd.fwd('Right')")
        pg.wait_for_timeout(300)
        check(pg.evaluate("__tvd.keys.fwdUsed") == 0, "a forwarded key that the page also got is ignored")
        pg.wait_for_timeout(500)
        pg.evaluate("__tvd.fwd('Left')")
        pg.wait_for_timeout(300)
        check(pg.evaluate("__tvd.keys.fwdUsed") == 1, "a forwarded key the page did not get is used")
        check(wait_msg("keys:") == "keys:fwd", "app told that forwarded keys are in use")

        report = json.loads(pg.evaluate("__tvd.report()"))
        for k in ("ua", "canPlay", "mse", "plays", "timing", "clickables", "room", "sound"):
            check(k in report, "report has " + k)
        check(report["room"] == "48215", "report room")
        check(report["clickables"] >= 3, "report clickables")

        # sound: a play() without a gesture starts muted instead of failing; the next key turns it on
        # (a fresh browser: Chromium lets an origin the user already pressed keys on autoplay later)
        b2 = p.chromium.launch(args=["--autoplay-policy=user-gesture-required"])
        ctx2 = b2.new_context(viewport={"width": 1920, "height": 1080})
        ctx2.add_init_script(bridge)
        pg2 = ctx2.new_page()
        cur_page[0] = pg2
        pg2.goto(base + "/room")
        ev(pg2, js)
        ev(pg2, "setTimeout(startSong, 50)")
        pg2.wait_for_timeout(800)
        check(ev(pg2, "songResult") == "", "song without a gesture: waits instead of failing (%r)" % ev(pg2, "songResult"))
        check(wait_msg("sound:locked") is not None, "app told: sound locked")
        check(ev(pg2, "document.body.innerText.indexOf('Oops') < 0"), "no Oops on the page")
        pg2.keyboard.press("ArrowUp")
        pg2.wait_for_timeout(400)
        check(ev(pg2, "songResult") == "ok" and ev(pg2, "!song.paused && !song.muted"), "the next key press started it with sound")
        check(wait_msg("sound:on") is not None, "app told: sound on")
        pg2.evaluate("song.pause()")

        # the site's own error text is reported
        pg2.evaluate("var d=document.createElement('div');d.textContent='Oops! Unable to start the song.';document.body.appendChild(d)")
        check(wait_msg("siteerr:", 4000) == "siteerr:Oops! Unable to start the song.", "site error text reported")
        # WebSocket wrapper logs failures
        pg2.evaluate("new WebSocket('ws://127.0.0.1:9')")
        pg2.wait_for_timeout(800)
        check(any(m.startswith("log:ws ") for m in msgs_of(pg2)), "WebSocket close/error logged")
        # media errors are logged
        pg2.evaluate("var v=document.createElement('video');v.src='/nope.webm';document.body.appendChild(v);v.load()")
        pg2.wait_for_timeout(800)
        check(any("media error" in m for m in msgs_of(pg2)), "media error logged")
        b2.close()
        cur_page[0] = pg

        # canvas-only screen: cursor
        pg.goto(base + "/canvas")
        ev(pg, js)
        pg.keyboard.press("ArrowRight")
        check(pg.evaluate("[...document.querySelectorAll('div')].some(d=>d.style.borderRadius==='50%'&&d.style.display==='block')"), "cursor shown on a canvas page")
        for _ in range(3):
            pg.keyboard.press("ArrowRight")
        pg.keyboard.press("Enter")
        hits = pg.evaluate("hits")
        check(len(hits) == 1 and hits[0][0] > 960, "OK clicks the canvas under the cursor: %s" % hits)

        # cursor mode set from the app, then ring/site
        pg.evaluate("__tvd.setMode('site')")
        pg.keyboard.press("ArrowLeft")
        pg.wait_for_timeout(100)
        check(len(pg.evaluate("hits")) == 1, "site mode: keys untouched")

        # the browser check page
        posted.clear()
        pd = ctx.new_page()
        pd.goto(base + "/diag.html?lang=ru&v=1.0.0&flag=True&hole=True&agent=desktop")
        for _ in range(200):
            if "/diag" in posted:
                break
            pd.wait_for_timeout(100)
        check("/diag" in posted, "browser check posted its result")
        if "/diag" in posted:
            r = json.loads(posted["/diag"])
            for k in ("autoplaySound", "audioContext", "codecs", "webmDecode", "fps", "localStorage"):
                check(k in r, "browser check has " + k)
            check(r.get("autoplaySound", "").startswith("blocked"), "browser check sees the autoplay block: %s" % r.get("autoplaySound"))
            print("  browser check sample:", {k: r.get(k) for k in ("autoplaySound", "audioContext", "webmDecode", "fps")})
        check(any(m.startswith("diag:") for m in msgs_of(pd)), "browser check also used the app bridge")
        check("Проверка браузера" in pd.inner_text("h1"), "browser check in Russian")
        pd.screenshot(path=str(ROOT / "docs" / "browser-check.png"))
        b.close()

    print(("OK " if not fails else "FAILED ") + "%d/%d checks" % (count[0] - len(fails), count[0]))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
