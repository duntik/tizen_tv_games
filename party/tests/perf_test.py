#!/usr/bin/env python3
"""/perf on every hub (kit/gfx.js posts a frame-time record of the TV page there): the Python hub, the LG service hub
(Node) and, if built (`dotnet build -c Release shell/test`), the C# hub of the Samsung shell.

  POST /perf {game, sid, ...} -> {ok, n}; GET /perf [?game=] -> {ok, records}; the same sid replaces its record; at
  most 40 kept; no game -> 400; too big -> 413; a CORS simple request (text/plain) works; the room API is unaffected.
  The LG hub keeps the records in <data dir>/perf.json across a restart.

    python3 party/tests/perf_test.py
"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request, urllib.error
HERE = os.path.dirname(os.path.abspath(__file__))
PARTY = os.path.dirname(HERE)
FAMILY = os.path.dirname(PARTY)
HUBTEST = os.path.join(FAMILY, "shell", "test", "bin", "Release", "net8.0", "HubTest.dll")
results = []


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra != "" and not cond) else ""), flush=True)


def call(base, method, path, body=None, ctype="text/plain;charset=UTF-8"):
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode("utf-8"))
    req = urllib.request.Request(base + path, data=data, method=method, headers={"Content-Type": ctype} if data is not None else {})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read() or b"{}"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}"), e.headers


def start(kind, port, tmp):
    if kind == "py":
        cmd = [sys.executable, os.path.join(PARTY, "server.py"), "--host", "127.0.0.1", "--port", str(port), "--state", os.path.join(tmp, "state.json"),
               "--packs-dir", os.path.join(tmp, "packs"), "--data-dir", os.path.join(tmp, "data"), "--no-build"]
        os.makedirs(os.path.join(tmp, "packs"), exist_ok=True)
    elif kind == "lg":
        cmd = ["node", os.path.join(FAMILY, "lg", "service", "main.js"), "--port", str(port), "--res", PARTY, "--state", os.path.join(tmp, "state.json"),
               "--data", os.path.join(tmp, "data")]
    else:
        cmd = ["dotnet", HUBTEST, str(port), PARTY, os.path.join(tmp, "state.json")]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(150):
        try:
            urllib.request.urlopen("http://127.0.0.1:%d/health" % port, timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    p.kill()
    raise RuntimeError(kind + " hub did not start")


def stop(p):
    p.terminate()
    try:
        p.wait(3)
    except Exception:
        p.kill()


def run(kind, port):
    tmp = tempfile.mkdtemp(prefix="perf-%s-" % kind)
    base = "http://127.0.0.1:%d" % port
    p = start(kind, port, tmp)
    try:
        st, r, _ = call(base, "GET", "/perf")
        check(st == 200 and r.get("ok") and r.get("records") == [], "%s: GET /perf, nothing yet" % kind, r)
        rec = {"sid": "abc123", "game": "tir", "version": "1.1.0", "level": "low", "scenes": {"ducks": {"frames": 300, "fps": 48.2, "p90": 24}}}
        st, r, h = call(base, "POST", "/perf", rec)
        check(st == 200 and r.get("ok") and r.get("n") == 1, "%s: POST /perf (text/plain, a CORS simple request)" % kind, (st, r))
        check((h.get("Access-Control-Allow-Origin") or "") == "*", "%s: /perf answers with CORS headers" % kind)
        rec["scenes"]["ducks"]["fps"] = 51.0
        st, r, _ = call(base, "POST", "/perf", rec)
        check(st == 200 and r.get("n") == 1, "%s: the same session replaces its record" % kind, r)
        call(base, "POST", "/perf", {"sid": "zz", "game": "battleship", "level": "high"})
        st, r, _ = call(base, "GET", "/perf")
        recs = r.get("records") or []
        check(len(recs) == 2 and recs[0]["game"] == "tir" and recs[0]["scenes"]["ducks"]["fps"] == 51.0 and recs[0].get("received"),
              "%s: GET /perf lists the records (with the time received)" % kind, recs)
        st, r, _ = call(base, "GET", "/perf?game=battleship")
        check([x["game"] for x in r.get("records") or []] == ["battleship"], "%s: GET /perf?game= filters" % kind, r)
        st, r, _ = call(base, "POST", "/perf", {"sid": "x", "level": "low"})
        check(st == 400, "%s: a record without a game is refused" % kind, st)
        st, r, _ = call(base, "POST", "/perf", {"game": "tir", "pad": "x" * 20000})
        check(st == 413, "%s: a record over 16 KB is refused" % kind, st)
        for k in range(45):
            call(base, "POST", "/perf", {"sid": "s%d" % k, "game": "quiz"})
        st, r, _ = call(base, "GET", "/perf")
        check(len(r.get("records") or []) == 40 and r["records"][-1]["sid"] == "s44", "%s: at most 40 records, the newest kept" % kind, len(r.get("records") or []))
        st, r, _ = call(base, "POST", "/api/rooms", {"game": "t", "lang": "en"})
        check(st == 200 and r.get("code"), "%s: the room API still works" % kind, r)
        if kind == "lg":
            time.sleep(6)                                      # the service writes perf.json from its janitor (every 5 s)
            stop(p)
            p = start(kind, port, tmp)
            st, r, _ = call(base, "GET", "/perf?game=quiz")
            check(len(r.get("records") or []) == 40, "lg: the records survive a restart of the service (data dir)", len(r.get("records") or []))
    finally:
        stop(p)
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    run("py", 8981)
    run("lg", 8982)
    if os.path.exists(HUBTEST):
        run("cs", 8983)
    else:
        print("  skip  cs: %s not built" % HUBTEST)
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
