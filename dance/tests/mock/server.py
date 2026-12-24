#!/usr/bin/env python3
"""Local MOCK of justdancenow.com for the tests (HTTPS + a WebSocket echo), served on 127.0.0.1:443.

Chromium is started with --host-resolver-rules="MAP justdancenow.com 127.0.0.1" and ignores the self-signed
certificate, so the wrapper's real code path (XHR https://justdancenow.com/ -> inject -> document.write) runs.

This is NOT a copy of the real site: it is a small invented page with the features the wrapper has to cope
with (room number top-left, a QR canvas, a cookie banner, an app-store nag over the room number, an autofocus
text field, links that leave the site, a canvas-only control, a <video>, an AudioContext, a WebSocket).

    python3 server.py [--port 443]      (needs root for 443; the tests run it in a thread)
"""
import base64
import hashlib
import json
import os
import socket
import ssl
import struct
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE / "site"
CERT = HERE / "cert.pem"
KEY = HERE / "key.pem"
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

STATE = {"pages": 0, "songs": 0, "ws": 0, "ws_msgs": 0, "app_delay": 1.2, "csp": True, "suspend_audio": False}
SOCKS = []
LOCK = threading.Lock()


def ensure_cert():
    if CERT.is_file() and KEY.is_file():
        return
    subprocess.check_call(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(KEY), "-out", str(CERT),
                           "-days", "30", "-subj", "/CN=justdancenow.com",
                           "-addext", "subjectAltName=DNS:justdancenow.com,DNS:*.justdancenow.com"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, code, body, ctype):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if self.headers.get("Upgrade", "").lower() == "websocket":
            return self.websocket()
        if path == "/__stats":
            return self.send(200, json.dumps(STATE), "application/json")
        if path == "/__killws":
            n = kill_ws()
            return self.send(200, json.dumps({"killed": n}), "application/json")
        if path == "/__audio":
            STATE["suspend_audio"] = self.path.endswith("=suspend")
            return self.send(200, "ok", "text/plain")
        if path == "/__csp":
            STATE["csp"] = self.path.endswith("=1")
            return self.send(200, "ok", "text/plain")
        if path == "/__delay":
            STATE["app_delay"] = float(self.path.split("=")[-1])
            return self.send(200, "ok", "text/plain")
        if path in ("/", "/index.html"):
            with LOCK:
                STATE["pages"] += 1
                n = STATE["pages"]
            html = (SITE / "index.html").read_text(encoding="utf-8").replace("{{ROOM}}", str(40000 + n * 17)).replace(
                "{{CSP}}", '<meta http-equiv="Content-Security-Policy" content="script-src \'self\' \'nonce-mock1\'">' if STATE["csp"] else "").replace(
                "{{AUDIO}}", "true" if STATE["suspend_audio"] else "false")
            return self.send(200, html, "text/html; charset=utf-8")
        if path == "/songs":
            STATE["songs"] += 1
            return self.send(200, (SITE / "songs.html").read_text(encoding="utf-8"), "text/html; charset=utf-8")
        if path == "/static/app.js":
            time.sleep(STATE["app_delay"])   # a slow bundle: the splash must hide the half-built page
            return self.send(200, (SITE / "app.js").read_text(encoding="utf-8"), "application/javascript")
        if path == "/static/site.css":
            return self.send(200, (SITE / "site.css").read_text(encoding="utf-8"), "text/css")
        if path == "/favicon.ico":
            return self.send(204, b"", "image/x-icon")
        return self.send(404, "not found", "text/plain")

    # ---- minimal RFC 6455 echo ----
    def websocket(self):
        key = self.headers.get("Sec-WebSocket-Key", "")
        acc = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", acc)
        self.end_headers()
        self.wfile.flush()
        conn = self.connection
        with LOCK:
            STATE["ws"] += 1
            SOCKS.append(conn)
        try:
            while True:
                head = self.rfile.read(2)
                if len(head) < 2:
                    break
                op = head[0] & 0x0F
                ln = head[1] & 0x7F
                if ln == 126:
                    ln = struct.unpack(">H", self.rfile.read(2))[0]
                elif ln == 127:
                    ln = struct.unpack(">Q", self.rfile.read(8))[0]
                mask = self.rfile.read(4) if head[1] & 0x80 else b"\0\0\0\0"
                data = bytearray(self.rfile.read(ln))
                for i in range(len(data)):
                    data[i] ^= mask[i % 4]
                if op == 8:
                    self.wfile.write(b"\x88\x00")
                    break
                if op == 1:
                    STATE["ws_msgs"] += 1
                    out = bytes(data)
                    self.wfile.write(bytes([0x81, len(out)]) + out if len(out) < 126 else bytes([0x81, 126]) + struct.pack(">H", len(out)) + out)
                    self.wfile.flush()
        except Exception:
            pass
        finally:
            with LOCK:
                if conn in SOCKS:
                    SOCKS.remove(conn)
            self.close_connection = True


def kill_ws():
    with LOCK:
        socks = list(SOCKS)
        del SOCKS[:]
    for s in socks:
        try:
            s.shutdown(socket.SHUT_RDWR)
        except Exception:
            pass
    return len(socks)


def serve(port=443):
    ensure_cert()
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    srv.daemon_threads = True
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(CERT), str(KEY))
    srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


if __name__ == "__main__":
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 443
    serve(port)
    print("mock justdancenow.com on https://127.0.0.1:%d" % port)
    while True:
        time.sleep(3600)
