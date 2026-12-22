#!/usr/bin/env python3
"""cloud/build.py and cloud/tools/build_packs.py (what the GitHub workflows run), offline.

    python3 cloud/tests/test_tools.py
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CLOUD = os.path.dirname(HERE)
BUILD_PACKS = os.path.join(CLOUD, "tools", "build_packs.py")
results = []


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:400]) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


PACKS = {
    "alpha/packs/alpha_pack.py": '''
NAME = "alpha"
TTL_HOURS = 24
DESCRIPTION = "Альфа"
def build(ctx):
    ctx.log("building alpha")
    return {"version": 1, "items": [{"n": i} for i in range(5)]}
def validate(data):
    return []
''',
    "beta/packs/beta_pack.py": '''
import os
NAME = "beta"
TTL_HOURS = 1
def build(ctx):
    if os.environ.get("BETA_FAIL"):
        raise RuntimeError("beta source is down")
    return {"version": 1, "items": [1, 2, 3]}
''',
    "gamma/packs/gamma_pack.py": '''
NAME = "gamma"
MAX_PROBLEMS = 0
def build(ctx):
    return {"version": 1, "items": [{"name": ""}]}
def validate(data):
    return ["empty name"]
''',
    "secret/packs/secret_pack.py": '''
NAME = "secret"
def build(ctx):
    return {"version": 1, "items": ["private"]}
''',
    "party/packs/example.py": '''
NAME = "alpha"
def build(ctx):
    return {"version": 1, "items": ["the party example must lose to the game's pack"]}
''',
    "broken/packs/broken.py": "this is not python(",
}


def run(root, out, *extra, env=None):
    cfg = os.path.join(root, "cfg.json")
    with open(cfg, "w") as f:
        json.dump({"skip": ["secret"]}, f)
    r = subprocess.run([sys.executable, BUILD_PACKS, "--root", root, "--config", cfg, "--out", out,
                        "--sparql-url", "http://127.0.0.1:9/none", "--fetch-interval", "0"] + list(extra),
                       capture_output=True, text=True, env=dict(os.environ, **(env or {})))
    idx = json.load(open(os.path.join(out, "index.json"))) if os.path.isfile(os.path.join(out, "index.json")) else {}
    return r, {p["name"]: p for p in idx.get("packs", [])}


def main():
    tmp = tempfile.mkdtemp(prefix="cloud-tools-")
    root = os.path.join(tmp, "family")
    for rel, text in PACKS.items():
        os.makedirs(os.path.dirname(os.path.join(root, rel)), exist_ok=True)
        with open(os.path.join(root, rel), "w") as f:
            f.write(text)

    print("\n[1] build_packs.py: first build")
    out1 = os.path.join(tmp, "out1")
    r, idx = run(root, out1)
    check(r.returncode == 0, "exit 0 even though some packs fail", r.stdout + r.stderr)
    check(idx.get("alpha", {}).get("available") and json.load(open(os.path.join(out1, "alpha.json")))["items"][0] == {"n": 0},
          "a game's pack is built (and wins over party/'s example with the same NAME)")
    check(idx.get("beta", {}).get("status") == "ok", "beta built")
    check(idx.get("gamma", {}).get("status") == "error" and not os.path.exists(os.path.join(out1, "gamma.json")),
          "validate() problems over MAX_PROBLEMS -> not published", idx.get("gamma"))
    check("secret" not in idx and not os.path.exists(os.path.join(out1, "secret.json")), "packs in the skip list are never built")
    check("broken" in r.stdout and "not loaded" in r.stdout, "a broken pack file is reported, not fatal")

    print("\n[2] TTL, failures keep the previous copy, --force, --only")
    out2 = os.path.join(tmp, "out2")
    r, idx = run(root, out2, "--previous", out1, env={"BETA_FAIL": "1"})
    check("previous copy reused" in r.stdout and idx["alpha"]["built_at"] == json.load(open(os.path.join(out1, "index.json")))["packs"][0]["built_at"],
          "alpha younger than its TTL -> reused, not rebuilt")
    check("beta" in idx and idx["beta"]["status"] == "ok", "beta also still fresh (1 h TTL) -> reused")
    # age beta's previous copy past its TTL
    prev = json.load(open(os.path.join(out1, "index.json")))
    for p in prev["packs"]:
        if p["name"] == "beta":
            p["built_at"] = int(time.time()) - 7200
    json.dump(prev, open(os.path.join(out1, "index.json"), "w"))
    out3 = os.path.join(tmp, "out3")
    r, idx = run(root, out3, "--previous", out1, env={"BETA_FAIL": "1"})
    check(idx["beta"]["status"] == "stale" and idx["beta"]["available"] and "down" in idx["beta"]["last_error"]
          and json.load(open(os.path.join(out3, "beta.json")))["items"] == [1, 2, 3],
          "expired + failing build -> previous good copy kept, marked stale", idx.get("beta"))
    check("::warning::" in r.stdout or "WARNING" in r.stdout, "the failure is reported as a warning")
    out4 = os.path.join(tmp, "out4")
    r, idx = run(root, out4, "--previous", out1, "--force")
    check(idx["alpha"]["built_at"] >= int(time.time()) - 5 and "building alpha" in r.stdout, "--force rebuilds fresh packs")
    out5 = os.path.join(tmp, "out5")
    r, idx = run(root, out5, "--previous", out1, "--only", "beta")
    check("building" in r.stdout and "- alpha: previous copy reused (not selected)" in r.stdout and idx["beta"]["status"] == "ok",
          "--only rebuilds just the named packs")

    print("\n[3] build.py: static assets")
    pub = os.path.join(tmp, "public")
    r = subprocess.run([sys.executable, os.path.join(CLOUD, "build.py"), "--packs", out3, "--out", pub],
                       capture_output=True, text=True)
    check(r.returncode == 0, "build.py runs", r.stdout + r.stderr)
    html = open(os.path.join(pub, "index.html"), encoding="utf-8").read()
    i_shim, i_script = html.find("/party-ws.js"), html.find("<script>")
    check(0 < i_shim < i_script, "the shim is loaded before the phone page's own script")
    check(html.count("/party-ws.js") == 1, "exactly one shim tag")
    for fn in ("party.js", "party-ws.js", "_headers", "packs/index.json", "packs/alpha.json", "packs/beta.json"):
        check(os.path.isfile(os.path.join(pub, fn)), "public/" + fn)
    idx = json.load(open(os.path.join(pub, "packs", "index.json")))
    av = {p["name"]: p["available"] for p in idx["packs"]}
    check(av == {"alpha": True, "beta": True, "gamma": False}, "index: available matches the files copied", av)
    hdr = open(os.path.join(pub, "_headers")).read()
    check("/packs/*\n  Access-Control-Allow-Origin: *" in hdr, "_headers gives packs CORS for the TV app")
    r = subprocess.run([sys.executable, os.path.join(CLOUD, "build.py"), "--out", pub], capture_output=True, text=True)
    idx = json.load(open(os.path.join(pub, "packs", "index.json")))
    check(r.returncode == 0 and idx["packs"] == [], "without packs: an empty index (the hub still works)")
    shutil.rmtree(tmp, ignore_errors=True)

    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("   FAILED: " + l)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
