#!/usr/bin/env python3
"""Read the LG Lab log through a hub room, for when the TV's own hub cannot be reached (approach B).

    python3 lg/lab/tools/cloud_log.py https://party-hub.NAME.workers.dev ROOMCODE [--out lab.log]

Joins the room shown under QR B as a player named "log"; LG Lab then sends its log tail (and a JSON summary)
to that player every 5 s while it changes. Works with the TV hub too (http://TV_IP:8890 + the QR A code).
Standard library only."""
import argparse, json, sys, urllib.request

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("hub"); ap.add_argument("code"); ap.add_argument("--out")
    a = ap.parse_args()
    hub = a.hub.rstrip("/")
    req = urllib.request.Request(hub + "/api/rooms/%s/join" % a.code, data=json.dumps({"name": "log"}).encode(),
                                 headers={"Content-Type": "text/plain"}, method="POST")
    me = json.loads(urllib.request.urlopen(req, timeout=10).read().decode())
    if not me.get("ok"):
        sys.exit("join failed: %s" % me)
    print("joined as %s; waiting for the log…" % me["name"], file=sys.stderr)
    s = urllib.request.urlopen(hub + "/api/rooms/%s/stream?id=%s&key=%s" % (a.code, me["id"], me["key"]), timeout=60)
    last = ""
    for raw in s:
        line = raw.decode("utf-8", "replace").rstrip("\n")
        if not line.startswith("data: "):
            continue
        m = json.loads(line[6:])
        v = m.get("view") if m.get("t") in ("hello", "view") else None
        if not v or v.get("text") in (None, last):
            continue
        text = v["text"]
        new = text[len(last):] if text.startswith(last[:200]) and len(text) > len(last) else text
        last = text
        sys.stdout.write(new); sys.stdout.flush()
        if a.out:
            open(a.out, "w", encoding="utf-8").write(text + "\n\nSUMMARY " + str(v.get("state_json", "")) + "\n")

if __name__ == "__main__":
    main()
