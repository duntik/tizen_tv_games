#!/usr/bin/env python3
"""Receives the log of a «Танцуем» debug build (build.py --debug http://<this host>:<port>) and writes it to a file.

    python3 beacon_server.py --port 8765 --log /a2s/jdn/tv.log

The TV app sends GET /l?n=<seq>&m=<line> as image requests. Lines are stored ASCII-only (non-ASCII as \\uXXXX),
one per line, in arrival order, with the sequence number, so `tail` through the Proxmox exec tool stays readable.
"""
import argparse
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

GIF = (b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,"
       b"\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--log", default="tv.log")
    a = ap.parse_args()
    out = open(a.log, "a", buffering=1)

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            q = parse_qs(urlparse(self.path).query)
            n = q.get("n", ["?"])[0]
            m = q.get("m", [""])[0]
            line = "%s #%s %s" % (time.strftime("%H:%M:%S"), n, m)
            out.write(line.encode("ascii", "backslashreplace").decode("ascii") + "\n")
            self.send_response(200)
            self.send_header("Content-Type", "image/gif")
            self.send_header("Content-Length", str(len(GIF)))
            self.end_headers()
            self.wfile.write(GIF)

        def log_message(self, *args):
            pass

    print("beacon server on :%d -> %s" % (a.port, a.log))
    sys.stdout.flush()
    ThreadingHTTPServer(("0.0.0.0", a.port), H).serve_forever()


if __name__ == "__main__":
    main()
