#!/usr/bin/env python3
"""First look at the REAL justdancenow.com from the home server (headless Chromium with CDP), stdlib only.

    python3 probe_cdp.py --cdp 127.0.0.1:9333 --bundle room-bundle.js --out /a2s/jdn/run1 [options]

Options:
  --ua tizen|desktop|none   user agent sent in HTTP headers AND seen by scripts (default tizen = the TV's string,
                            so the server-side reaction is the TV's). The layer's own UA mode is set by --mode.
  --mode auto|desktop|tv    the layer's UA mode (default auto)
  --plain                   do not inject our layer (to see what the site does on its own)
  --wait 25                 seconds to watch the page
  --keys Down,Down,Enter    remote keys to press after the wait (Up/Down/Left/Right/Enter/Back/Red/Green/Yellow/Blue)
  --url https://justdancenow.com/

What it does: opens a new tab, sets 1920x1080, the user agent, injects our layer with
Page.addScriptToEvaluateOnNewDocument (runs before the site's scripts, like the TV loader's write mode), opens
the site, and writes into --out:
  shot-03s.png shot-10s.png shot-<wait>s.png [shot-keys-N.png]   screenshots
  layer.log      the layer's debug report (UA seen, clickables, room number/QR found, video/canvas, ws, cookie)
  network.log    every request / response status / websocket / failed load
  console.log    console messages and exceptions
  page.html      the DOM after the wait (first 400 KB)
  summary.txt    the short version + a rough ASCII picture of the screen (ASCII only) — read this first
Everything printed is ASCII so it survives the Proxmox exec tool.
"""
import argparse
import base64
import json
import os
import socket
import struct
import sys
import time
import urllib.request
import zlib

TIZEN_UA = ("Mozilla/5.0 (SMART-TV; LINUX; Tizen 10.0) AppleWebKit/537.36 (KHTML, like Gecko) "
            "120.0.6099.5/10.0 TV Safari/537.36")
DESKTOP_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Safari/537.36")
KEYS = {"Up": ("ArrowUp", 38), "Down": ("ArrowDown", 40), "Left": ("ArrowLeft", 37), "Right": ("ArrowRight", 39),
        "Enter": ("Enter", 13), "Back": ("Escape", 27), "Red": ("", 403), "Green": ("", 404), "Yellow": ("", 405),
        "Blue": ("", 406)}


def asc(s):
    return str(s).encode("ascii", "backslashreplace").decode("ascii")


def png_rows(data):
    """Decode a small 8-bit RGB/RGBA non-interlaced PNG (what Chrome writes) -> (w, h, rows of (r,g,b))."""
    pos, w, h, ctype, idat = 8, 0, 0, 0, b""
    while pos < len(data):
        n = struct.unpack(">I", data[pos:pos + 4])[0]
        kind, body = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + n]
        if kind == b"IHDR":
            w, h, _, ctype = struct.unpack(">IIBB", body[:10])
        elif kind == b"IDAT":
            idat += body
        pos += 12 + n
    bpp = 4 if ctype == 6 else 3
    raw, stride, prev, rows, i = zlib.decompress(idat), w * bpp, bytearray(w * bpp), [], 0
    for _ in range(h):
        f, line = raw[i], bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + ((a + b) >> 1)) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append([(line[x], line[x + 1], line[x + 2]) for x in range(0, stride, bpp)])
        prev = line
    return w, h, rows


def ascii_preview(data, cols=96, lines=27):
    """A rough picture of the screen for a text-only channel: brightness as characters."""
    w, h, rows = png_rows(data)
    ramp = " .:-=+*#%@"
    out = []
    for ly in range(lines):
        y = min(h - 1, int((ly + 0.5) * h / lines))
        s = ""
        for cx in range(cols):
            r, g, b = rows[y][min(w - 1, int((cx + 0.5) * w / cols))]
            s += ramp[min(9, int((0.299 * r + 0.587 * g + 0.114 * b) / 25.6))]
        out.append("|" + s + "|")
    return "\n".join(out)


class WS(object):
    """Minimal RFC 6455 client (text frames, client masking), enough for CDP."""

    def __init__(self, url):
        assert url.startswith("ws://")
        hostport, path = url[5:].split("/", 1)
        host, port = hostport.split(":")
        self.s = socket.create_connection((host, int(port)), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        req = ("GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
               "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n") % (path, hostport, key)
        self.s.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.s.recv(4096)
            if not chunk:
                raise IOError("websocket handshake failed")
            buf += chunk
        if b" 101 " not in buf.split(b"\r\n")[0]:
            raise IOError("websocket handshake: " + buf.split(b"\r\n")[0].decode("latin-1"))
        self.rest = buf.split(b"\r\n\r\n", 1)[1]

    def _read(self, n):
        while len(self.rest) < n:
            chunk = self.s.recv(65536)
            if not chunk:
                raise IOError("websocket closed")
            self.rest += chunk
        out, self.rest = self.rest[:n], self.rest[n:]
        return out

    def send(self, text):
        data = text.encode("utf-8")
        head = bytearray([0x81])
        n = len(data)
        if n < 126:
            head.append(0x80 | n)
        elif n < 65536:
            head.append(0x80 | 126)
            head += struct.pack(">H", n)
        else:
            head.append(0x80 | 127)
            head += struct.pack(">Q", n)
        mask = os.urandom(4)
        body = bytearray(data)
        for i in range(n):
            body[i] ^= mask[i % 4]
        self.s.sendall(bytes(head) + mask + bytes(body))

    def recv(self):
        msg = b""
        while True:
            h = self._read(2)
            op, fin = h[0] & 0x0F, h[0] & 0x80
            n = h[1] & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            data = self._read(n)
            if op == 9:      # ping
                continue
            if op == 8:
                raise IOError("websocket closed by browser")
            msg += data
            if fin:
                return msg.decode("utf-8", "replace")


class CDP(object):
    def __init__(self, ws_url, out):
        self.ws = WS(ws_url)
        self.n = 0
        self.out = out
        self.net = open(os.path.join(out, "network.log"), "w")
        self.con = open(os.path.join(out, "console.log"), "w")
        self.stats = {"requests": 0, "failed": 0, "ws": 0, "status": {}}

    def call(self, method, params=None, timeout=60):
        self.n += 1
        my = self.n
        self.ws.send(json.dumps({"id": my, "method": method, "params": params or {}}))
        end = time.time() + timeout
        while time.time() < end:
            m = json.loads(self.ws.recv())
            if m.get("id") == my:
                if "error" in m:
                    raise RuntimeError("%s: %s" % (method, m["error"]))
                return m.get("result", {})
            self.event(m)
        raise RuntimeError("timeout " + method)

    def pump(self, seconds):
        self.ws.s.settimeout(0.5)
        end = time.time() + seconds
        while time.time() < end:
            try:
                self.event(json.loads(self.ws.recv()))
            except socket.timeout:
                pass
        self.ws.s.settimeout(60)

    def event(self, m):
        meth, p = m.get("method"), m.get("params", {})
        if meth == "Network.requestWillBeSent":
            self.stats["requests"] += 1
            self.net.write("REQ %s %s\n" % (p["request"]["method"], asc(p["request"]["url"][:300])))
        elif meth == "Network.responseReceived":
            st = p["response"]["status"]
            self.stats["status"][st] = self.stats["status"].get(st, 0) + 1
            self.net.write("RES %s %s %s\n" % (st, p["response"].get("mimeType", ""), asc(p["response"]["url"][:300])))
        elif meth == "Network.loadingFailed":
            self.stats["failed"] += 1
            self.net.write("FAIL %s %s\n" % (p.get("errorText"), p.get("requestId")))
        elif meth == "Network.webSocketCreated":
            self.stats["ws"] += 1
            self.net.write("WS %s\n" % asc(p["url"][:300]))
        elif meth == "Network.webSocketClosed":
            self.net.write("WS-CLOSED %s\n" % p.get("requestId"))
        elif meth == "Runtime.consoleAPICalled":
            args = " ".join(asc(a.get("value", a.get("description", "")))[:300] for a in p.get("args", []))
            self.con.write("%s %s\n" % (p.get("type"), args))
        elif meth == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            self.con.write("EXC %s %s\n" % (asc(d.get("text", "")), asc((d.get("exception") or {}).get("description", ""))[:400]))

    def eval(self, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        return (r.get("result") or {}).get("value")

    def shot(self, name):
        r = self.call("Page.captureScreenshot", {"format": "png"})
        with open(os.path.join(self.out, name), "wb") as f:
            f.write(base64.b64decode(r["data"]))

    def preview(self):
        r = self.call("Page.captureScreenshot", {"format": "png", "clip": {"x": 0, "y": 0, "width": 1920, "height": 1080, "scale": 0.1}})
        return ascii_preview(base64.b64decode(r["data"]))

    def key(self, name):
        key, code = KEYS[name]
        base = {"windowsVirtualKeyCode": code, "nativeVirtualKeyCode": code}
        if key:
            base["key"] = key
            base["code"] = key
        self.call("Input.dispatchKeyEvent", dict(base, type="rawKeyDown"))
        self.call("Input.dispatchKeyEvent", dict(base, type="keyUp"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cdp", default="127.0.0.1:9333")
    ap.add_argument("--bundle", default="room-bundle.js")
    ap.add_argument("--out", default="/a2s/jdn/run")
    ap.add_argument("--ua", default="tizen", choices=["tizen", "desktop", "none"])
    ap.add_argument("--mode", default="auto", choices=["auto", "desktop", "tv"])
    ap.add_argument("--plain", action="store_true")
    ap.add_argument("--wait", type=int, default=25)
    ap.add_argument("--keys", default="")
    ap.add_argument("--url", default="https://justdancenow.com/")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    ver = json.loads(urllib.request.urlopen("http://%s/json/version" % a.cdp, timeout=10).read())
    print("browser: " + asc(ver.get("Browser")))
    req = urllib.request.Request("http://%s/json/new?about:blank" % a.cdp, method="PUT")
    try:
        tab = json.loads(urllib.request.urlopen(req, timeout=10).read())
    except Exception:
        tab = json.loads(urllib.request.urlopen("http://%s/json/new?about:blank" % a.cdp, timeout=10).read())
    c = CDP(tab["webSocketDebuggerUrl"], a.out)
    try:
        for d in ("Page", "Network", "Runtime"):
            c.call(d + ".enable")
        c.call("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False})
        if a.ua != "none":
            ua = TIZEN_UA if a.ua == "tizen" else DESKTOP_UA
            c.call("Network.setUserAgentOverride", {"userAgent": ua})
        if not a.plain:
            code = open(a.bundle, encoding="utf-8").read()
            cfg = {"debug": True, "ua": a.mode, "hint": True, "cookies": "necessary", "splashMax": 20000}
            c.call("Page.addScriptToEvaluateOnNewDocument",
                   {"source": "if (window.top === window) { window.__jdtvCfg = %s;\n%s }" % (json.dumps(cfg), code)})
        t0 = time.time()
        c.call("Page.navigate", {"url": a.url})
        marks = sorted(set([m for m in (3, 10) if m < a.wait] + [a.wait]))
        for m in marks:
            c.pump(max(0, t0 + m - time.time()))
            c.shot("shot-%02ds.png" % m)
            print("shot at %ds" % m)
        for i, k in enumerate([x for x in a.keys.split(",") if x]):
            c.key(k)
            c.pump(0.8)
            c.shot("shot-keys-%d-%s.png" % (i + 1, k))
        if not a.plain:
            c.eval("window.__jdtv && window.__jdtv.probe.report('final')")
        info = c.eval("""(function () {
          var j = window.__jdtv, r = j ? j.site.room() : null;
          return {
            url: location.href, title: document.title, ready: document.readyState,
            nodes: document.getElementsByTagName('*').length,
            ua: navigator.userAgent, layer: !!j, uaApplied: j ? j.ua.applied : null, uaReads: j ? j.ua.reads : null,
            room: r ? r.code : null, qr: r && r.qr ? (r.qr.tagName + '#' + r.qr.id) : null,
            canvases: document.querySelectorAll('canvas').length, videos: document.querySelectorAll('video').length,
            iframes: document.querySelectorAll('iframe').length,
            clickables: j ? j.nav.candidates().length : null,
            cookie: j ? j.site.cookieState : null, nags: j ? j.site.nagsHidden : null,
            imeBlocked: j ? j.guard.blocked : null, offsite: j ? j.guard.offsite : null,
            ws: j ? j.probe.ws.map(function (w) { return w.state + ' ' + w.url; }) : null,
            sound: j ? (j.probe.locked() ? 'locked' : 'ok') : null,
            text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 600)
          };
        })()""")
        log = c.eval("window.__jdtv ? window.__jdtv.buf.join('\\n') : ''") or ""
        with open(os.path.join(a.out, "layer.log"), "w") as f:
            f.write(asc(log) + "\n")
        html = c.eval("document.documentElement.outerHTML") or ""
        with open(os.path.join(a.out, "page.html"), "w", encoding="utf-8") as f:
            f.write(html[:400000])
        lines = ["url=%s ua_mode_http=%s layer=%s plain=%s" % (info.get("url"), a.ua, a.mode, a.plain)]
        for k in ("title", "ready", "nodes", "ua", "layer", "uaApplied", "uaReads", "room", "qr", "canvases", "videos",
                  "iframes", "clickables", "cookie", "nags", "imeBlocked", "offsite", "sound", "ws", "text"):
            lines.append("%s: %s" % (k, info.get(k)))
        lines.append("network: %s" % json.dumps(c.stats))
        try:
            lines.append("screen now (brightness, 1 char = 20x40 px):\n" + c.preview())
        except Exception as e:
            lines.append("preview failed: %s" % e)
        summary = asc("\n".join(lines))
        with open(os.path.join(a.out, "summary.txt"), "w") as f:
            f.write(summary + "\n")
        print(summary)
    finally:
        c.net.close()
        c.con.close()
        try:
            urllib.request.urlopen("http://%s/json/close/%s" % (a.cdp, tab["id"]), timeout=5).read()
        except Exception:
            pass


if __name__ == "__main__":
    main()
