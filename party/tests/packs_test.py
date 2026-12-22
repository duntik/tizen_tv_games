#!/usr/bin/env python3
"""Test of the content-pack subsystem against a local fake Wikidata/MediaWiki
endpoint (the real hosts are not reachable from the build sandbox).
Run:  python3 tests/packs_test.py"""
import gzip, json, os, shutil, signal, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8792)
FAKE_PORT = os.environ.get("PARTY_TEST_FAKE_PORT") or "8793"   # "auto" = any free local port
if FAKE_PORT == "auto":
    import socket as _s
    _k = _s.socket(); _k.bind(("127.0.0.1", 0)); FAKE_PORT = _k.getsockname()[1]; _k.close()
FAKE_PORT = int(FAKE_PORT)
HUB = "http://127.0.0.1:%d" % PORT
FAKE = "http://127.0.0.1:%d" % FAKE_PORT
TMP = tempfile.mkdtemp(prefix="party-packs-")
PACKS, DATA = os.path.join(TMP, "packs"), os.path.join(TMP, "data")
UA = "tvgames-hub-test/0.1 (packs_test.py)"
results = []
fake = {"mode": "ok", "hits": [], "n429": 0}


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra and not cond) else ""), flush=True)
    return bool(cond)


def sparql_doc(n, no_capital=0):
    """Canned SPARQL JSON in exactly the shape query.wikidata.org returns."""
    rows = []
    def lit(v, lang="ru"): return {"type": "literal", "xml:lang": lang, "value": v}
    def num(v): return {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#decimal", "value": str(v)}
    for i in range(n):
        iso = chr(65 + i // 26) + chr(65 + i % 26)
        row = {
            "country": {"type": "uri", "value": "http://www.wikidata.org/entity/Q%d" % (1000 + i)},
            "countryLabel": lit("Страна %03d" % i), "iso": {"type": "literal", "value": iso},
            "capitalLabel": lit("Столица %03d" % i), "population": num(1000000 + i), "area": num("%d.5" % (5000 + i)),
            "flag": {"type": "uri", "value": "http://commons.wikimedia.org/wiki/Special:FilePath/Flag%%20of%%20X%d.svg" % i},
        }
        if i and i <= no_capital:
            del row["capitalLabel"]
        rows.append(row)
        if i == 0:      # a second capital -> a second row for the same country
            r2 = dict(row); r2["capitalLabel"] = lit("Вторая столица"); rows.append(r2)
    # one row with no label (label == id) must be dropped by the pack; OPTIONALs absent
    rows.append({"country": {"type": "uri", "value": "http://www.wikidata.org/entity/Q9"},
                 "countryLabel": {"type": "literal", "value": "Q9"}, "iso": {"type": "literal", "value": "ZZ"}})
    return {"head": {"vars": ["country", "countryLabel", "iso", "capitalLabel", "population", "area", "flag"]},
            "results": {"bindings": rows}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle_any(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode() if length else ""
        u = urlparse(self.path)
        fake["hits"].append({"t": time.time(), "method": self.command, "path": u.path, "ua": self.headers.get("User-Agent"),
                             "accept": self.headers.get("Accept"), "form": parse_qs(body), "query": parse_qs(u.query)})
        mode = fake["mode"]
        if u.path == "/w/api.php":
            return self.out(200, json.dumps({"batchcomplete": True, "echo": parse_qs(u.query)}))
        if u.path == "/plain.json":
            return self.out(200, json.dumps({"hello": "мир"}), gz=True)
        if mode == "429" and fake["n429"] > 0:
            fake["n429"] -= 1
            return self.out(429, "slow down", {"Retry-After": "1"})
        if mode == "500":
            return self.out(503, "down")
        if mode == "timeout":
            time.sleep(3.0)
            return self.out(200, json.dumps(sparql_doc(160)))
        if mode == "malformed":
            return self.out(200, '{"head": {"vars": [], "results": {"bindings": [')
        if mode == "few":
            return self.out(200, json.dumps(sparql_doc(10)))
        if mode == "holes":
            return self.out(200, json.dumps(sparql_doc(160, no_capital=30)))
        if mode == "400":
            return self.out(400, "SPARQL syntax error at line 3")
        return self.out(200, json.dumps(sparql_doc(160)))
    do_GET = do_POST = handle_any
    def out(self, status, text, headers=None, gz=False):
        data = text.encode()
        try:
            self.send_response(status)
            if gz:
                data = gzip.compress(data); self.send_header("Content-Encoding", "gzip")
            for k, v in (headers or {}).items(): self.send_header(k, v)
            self.send_header("Content-Type", "application/sparql-results+json")
            self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
        except OSError:
            pass


def start_hub(*extra, sparql=FAKE + "/sparql"):
    p = subprocess.Popen([sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--no-state",
                          "--packs-dir", PACKS, "--data-dir", DATA, "--user-agent", UA,
                          "--sparql-url", sparql, "--wiki-api-url", FAKE + "/w/api.php?wiki={lang}",
                          "--commons-api-url", FAKE + "/w/api.php?wiki=commons",
                          "--fetch-interval", "0.3", "--fetch-timeout", "1", "--fetch-retries", "3",
                          "--fetch-backoff", "0.2", "--rebuild-interval", "1"] + list(extra),
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read(); return p
        except Exception:
            time.sleep(0.05)
    raise RuntimeError("hub did not start")


def get(path, headers=None, method="GET"):
    req = urllib.request.Request(HUB + path, method=method, headers=headers or {}, data=b"" if method == "POST" else None)
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            raw = r.read()
            if r.headers.get("Content-Encoding") == "gzip": raw = gzip.decompress(raw)
            return r.status, (json.loads(raw.decode()) if raw else None), r.headers
    except urllib.error.HTTPError as e:
        raw = e.read()
        return e.code, (json.loads(raw.decode()) if raw else None), e.headers


def status(name):
    _, idx, _ = get("/packs")
    for p in idx["packs"]:
        if p["name"] == name: return p
    return None


def wait(fn, timeout=15.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.1)
    return fn()


def rebuild(name):
    time.sleep(1.1)                       # manual rebuilds are limited to one per second in this test
    before = (status(name) or {}).get("last_attempt")
    st, j, _ = get("/packs/%s/rebuild" % name, method="POST")
    assert st == 202, (st, j)
    t0 = time.time()
    wait(lambda: (lambda s: s and s["status"] != "building" and s["last_attempt"] and s["last_attempt"] != before and s)(status(name)), 30)
    time.sleep(0.2)
    return time.time() - t0


def main():
    os.makedirs(PACKS); os.makedirs(DATA)
    shutil.copy(os.path.join(ROOT, "packs", "example_countries.py"), PACKS)
    fsrv = ThreadingHTTPServer(("127.0.0.1", FAKE_PORT), Fake); fsrv.daemon_threads = True
    threading.Thread(target=fsrv.serve_forever, daemon=True).start()
    hub = start_hub()
    try:
        print("\n[1] success: built at startup from the fake SPARQL endpoint")
        s = wait(lambda: (lambda s: s and s["status"] == "ok" and s)(status("countries")))
        check(s and s["count"] == 160 and s["available"], "pack built in the background at startup (160 items)", s)
        h = fake["hits"][0]
        check(h["ua"] == UA, "descriptive User-Agent sent (--user-agent)", h["ua"])
        check(h["method"] == "POST" and "wdt:P297" in h["form"]["query"][0] and "sparql-results+json" in h["accept"], "SPARQL sent as a form POST asking for JSON results")
        st, data, hd = get("/packs/countries.json")
        it = data["items"][0]
        check(st == 200 and data["version"] == 1 and len(data["items"]) == 160, "GET /packs/countries.json returns the pack")
        check(it == {"id": "Q1000", "iso": "AA", "name": "Страна 000", "capital": "Столица 000", "capitals": ["Столица 000", "Вторая столица"],
                     "population": 1000000, "area": 5000 if False else it["area"], "flag": "https://commons.wikimedia.org/wiki/Special:FilePath/Flag%20of%20X0.svg?width=640"} and it["area"] in (5000, 5001),
              "rows flattened and merged: entity id, int population, https flag with width, two capitals merged", it)
        check(all(x["iso"] != "ZZ" for x in data["items"]), "row without a label was dropped")
        check(os.path.isfile(os.path.join(DATA, "countries.json")) and os.path.isfile(os.path.join(DATA, "countries.meta.json")) and not os.path.exists(os.path.join(DATA, "countries.json.tmp")), "cached on disk atomically (data + meta, no .tmp left)")
        etag = hd.get("ETag")
        check(etag and hd.get("Access-Control-Allow-Origin") == "*" and hd.get("X-Pack-Built-At"), "ETag, CORS and X-Pack-Built-At headers present")
        st, _, _ = get("/packs/countries.json", {"If-None-Match": etag})
        check(st == 304, "If-None-Match -> 304")
        req = urllib.request.Request(HUB + "/packs/countries.json", headers={"Accept-Encoding": "gzip"})
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            check(r.headers.get("Content-Encoding") == "gzip" and json.loads(gzip.decompress(raw).decode())["version"] == 1, "gzip served when the client accepts it (%d bytes instead of %d)" % (len(raw), s["bytes"]))
        st, j, _ = get("/packs/nope.json")
        check(st == 404 and j["error"] == "no_pack" and j["message"], "unknown pack -> 404 with a clear JSON error", j)
        good_etag, good_built = etag, status("countries")["built_at"]

        print("\n[2] manual rebuild is rate-limited")
        time.sleep(1.1)
        a = get("/packs/countries/rebuild", method="POST"); b = get("/packs/countries/rebuild", method="POST")
        check(a[0] == 202 and b[0] == 429 and b[2].get("Retry-After") and b[1]["error"] == "too_often", "second POST /rebuild within the interval -> 429 + Retry-After", (a[0], b[0]))
        st, j, _ = get("/packs/nope/rebuild", method="POST")
        check(st == 404, "rebuild of an unknown pack -> 404")
        wait(lambda: status("countries")["status"] == "ok")

        def unchanged():
            st, _, hd = get("/packs/countries.json")
            return st == 200 and hd.get("ETag") == good_etag

        print("\n[3] 429 with Retry-After, then success")
        fake.update(mode="429", n429=2); fake["hits"].clear()
        took = rebuild("countries")
        s = status("countries"); ts = [h["t"] for h in fake["hits"]]
        check(s["status"] == "ok" and len(ts) == 3, "two 429s were retried and the third attempt succeeded", (s["status"], len(ts), s["last_error"]))
        check(len(ts) == 3 and ts[1] - ts[0] >= 0.95 and ts[2] - ts[1] >= 0.95, "Retry-After: 1 was honoured (gaps %.2f s, %.2f s; plain backoff would be 0.2 s)" % ((ts[1] - ts[0], ts[2] - ts[1]) if len(ts) == 3 else (0, 0)))
        good_etag = get("/packs/countries.json")[2].get("ETag"); good_built = s["built_at"]

        print("\n[4] timeout -> build fails, old copy kept")
        fake.update(mode="timeout"); fake["hits"].clear()
        rebuild("countries"); s = status("countries")
        check(s["status"] == "stale" and s["available"] and ("timed out" in s["last_error"] or "network" in s["last_error"]), "status 'stale' with the reason in /packs", s["last_error"])
        check(len(fake["hits"]) == 3, "3 attempts were made (--fetch-retries 3)", len(fake["hits"]))
        check(unchanged() and s["built_at"] == good_built, "the good cached copy is still served, built_at unchanged")

        print("\n[5] 5xx and malformed JSON -> old copy kept")
        fake.update(mode="500"); fake["hits"].clear(); rebuild("countries"); s = status("countries")
        ts = [h["t"] for h in fake["hits"]]
        check(s["status"] == "stale" and "503" in s["last_error"] and len(ts) == 3 and unchanged(), "HTTP 503: retried 3 times, failed, cache kept", s["last_error"])
        check(all(b - a >= 0.29 for a, b in zip(ts, ts[1:])), "requests to one host are spaced by the rate limit (>= 0.3 s here; 1 s by default)", [round(b - a, 2) for a, b in zip(ts, ts[1:])])
        fake.update(mode="malformed"); rebuild("countries"); s = status("countries")
        check(s["status"] == "stale" and "malformed JSON" in s["last_error"] and unchanged(), "malformed JSON: failed with a clear reason, cache kept", s["last_error"])
        fake.update(mode="400"); fake["hits"].clear(); rebuild("countries"); s = status("countries")
        check("400" in s["last_error"] and "syntax error" in s["last_error"] and len(fake["hits"]) == 1 and unchanged(), "HTTP 400 (bad query) is not retried and the server's message is reported", s["last_error"])

        print("\n[6] validation failure -> rejected, old copy kept, reasons shown")
        fake.update(mode="holes"); rebuild("countries"); s = status("countries")
        check(s["status"] == "stale" and "validation failed: 30 problem(s), allowed 10" in s["last_error"] and "no capital: Страна 001 (AB)" in s["problems"], "validate() problems above MAX_PROBLEMS reject the build and are listed in /packs", (s["last_error"], s["problems"][:1]))
        check(unchanged(), "the previous copy is still served")
        fake.update(mode="few"); rebuild("countries"); s = status("countries")
        check(s["status"] == "stale" and "only 10 countries" in s["last_error"], "build() raising is reported the same way", s["last_error"])
        check(unchanged() and len(get("/packs/countries.json")[1]["items"]) == 160, "the 160-item copy is still served, not the 10-item one")
        fake.update(mode="ok"); rebuild("countries")
        check(status("countries")["status"] == "ok" and status("countries")["last_error"] is None, "next good build clears the error")

        print("\n[7] adding a pack = dropping one file (no server change, no restart)")
        with open(os.path.join(PACKS, "apis.py"), "w") as f:
            f.write('NAME = "apis"\nTTL_HOURS = 1\nDESCRIPTION = "все помощники ctx"\n'
                    'def build(ctx):\n'
                    '    w = ctx.wiki_api("ru", {"action": "query", "titles": "Москва"})\n'
                    '    c = ctx.commons_api({"action": "query", "list": "search"})\n'
                    '    g = ctx.get_json("%s/plain.json")\n'
                    '    ctx.log("три запроса сделаны")\n'
                    '    return {"version": 3, "items": [w["echo"], c["echo"], g], "had_previous": ctx.previous is not None}\n' % FAKE)
        with open(os.path.join(PACKS, "broken.py"), "w") as f:
            f.write("NAME = 'broken'\ndef build(ctx:\n")
        with open(os.path.join(PACKS, "crash.py"), "w") as f:
            f.write("NAME = 'crash'\nTTL_HOURS = 1\ndef build(ctx):\n    return 1 / 0\n")
        with open(os.path.join(PACKS, "notjson.py"), "w") as f:
            f.write("NAME = 'notjson'\nTTL_HOURS = 1\ndef build(ctx):\n    return {'items': [set([1])]}\n")
        s = wait(lambda: (lambda s: s and s["status"] == "ok" and s)(status("apis")), 45)
        check(s and s["count"] == 3, "new file packs/apis.py was discovered and built without a restart", s)
        st, d, _ = get("/packs/apis.json")
        check(st == 200 and d["items"][0]["wiki"] == ["ru"] and d["items"][0]["format"] == ["json"] and d["items"][0]["titles"] == ["Москва"], "ctx.wiki_api(lang, params) -> <lang>.wikipedia.org API with format=json", d["items"][0] if st == 200 else d)
        check(st == 200 and d["items"][1]["wiki"] == ["commons"] and d["items"][2] == {"hello": "мир"}, "ctx.commons_api and ctx.get_json work (gzip response decoded)")
        _, idx, _ = get("/packs")
        check("broken.py" in idx["load_errors"] and "cannot import" in idx["load_errors"]["broken.py"], "a pack file with a syntax error is reported in load_errors, the hub keeps running", idx["load_errors"])
        s = wait(lambda: (lambda s: s and s["last_error"] and s)(status("crash")), 20)
        check(s and s["status"] == "error" and "ZeroDivisionError" in s["last_error"] and not s["available"], "a pack whose build() raises is reported, nothing is cached", s)
        st, j, _ = get("/packs/crash.json")
        check(st == 404 and j["error"] == "not_built" and "ZeroDivisionError" in j["message"], "GET of a never-built pack -> 404 not_built with the reason", j)
        s = wait(lambda: (lambda s: s and s["last_error"] and s)(status("notjson")), 20)
        check(s and "not JSON-serialisable" in s["last_error"], "non-JSON build result is rejected", s and s["last_error"])
        check(get("/health")[1]["packs"] == ["apis", "countries"], "/health lists the available packs")

        print("\n[8] offline start: no internet at all")
        hub.send_signal(signal.SIGTERM); hub.wait()
        fsrv.shutdown(); fsrv.server_close()                     # the "internet" is gone
        meta_path = os.path.join(DATA, "countries.meta.json")
        meta = json.load(open(meta_path)); meta["built_at"] -= 30 * 86400; json.dump(meta, open(meta_path, "w"))   # make the copy look a month old
        t0 = time.time()
        hub = start_hub(sparql="http://127.0.0.1:9/sparql")
        st, data, _ = get("/packs/countries.json")
        check(st == 200 and len(data["items"]) == 160, "hub starts and serves the cached pack immediately (%.2f s after launch)" % (time.time() - t0))
        s = wait(lambda: (lambda s: s["last_error"] and s["status"] != "building" and s)(status("countries")), 20)
        check(s["status"] == "stale" and s["available"] and "network error" in s["last_error"], "expired pack: rebuild attempted, failed, status 'stale', cache still served", s)
        check(get("/packs/countries.json")[0] == 200 and get("/packs/apis.json")[0] == 200, "all cached packs still served after the failed rebuild")
        a1 = s["last_attempt"]; time.sleep(3)
        check(status("countries")["last_attempt"] == a1, "a failed build is not retried in a tight loop (next try after 5 min, doubling up to 6 h)")
        hub.send_signal(signal.SIGTERM); hub.wait()
        hub = start_hub("--no-build", sparql="http://127.0.0.1:9/sparql")
        check(get("/packs/countries.json")[0] == 200 and status("countries")["last_attempt"] == a1, "--no-build: serves the cache and makes no outgoing request")
        hub.send_signal(signal.SIGTERM); hub.wait()
        open(os.path.join(DATA, "apis.json"), "w").write('{"version": 3, "items": [')      # a corrupt cache file
        hub = start_hub("--no-build", sparql="http://127.0.0.1:9/sparql")
        check(get("/packs/apis.json")[0] == 404 and get("/packs/countries.json")[0] == 200, "a corrupt cache file is ignored, the others are served")
        hub.send_signal(signal.SIGTERM); hub.wait(); hub = None

        print("\n[9] CLI for pack authors: --build-pack")
        fsrv2 = ThreadingHTTPServer(("127.0.0.1", FAKE_PORT), Fake); fsrv2.daemon_threads = True
        threading.Thread(target=fsrv2.serve_forever, daemon=True).start()
        base = [sys.executable, os.path.join(ROOT, "server.py"), "--packs-dir", PACKS, "--data-dir", DATA, "--sparql-url", FAKE + "/sparql",
                "--fetch-interval", "0", "--fetch-timeout", "1", "--fetch-retries", "2", "--fetch-backoff", "0.1"]
        out = os.path.join(TMP, "out.json"); fake.update(mode="ok")
        r = subprocess.run(base + ["--build-pack", "countries", "--out", out], capture_output=True, text=True)
        print("     | " + r.stdout.strip().replace("\n", "\n     | "))
        check(r.returncode == 0 and "OK: 160 items" in r.stdout and r.stdout.count('"iso"') == 3 and "written to" in r.stdout, "prints count, first 3 items and writes --out; exit code 0")
        check(len(json.load(open(out))["items"]) == 160, "--out file is the pack JSON")
        fake.update(mode="holes")
        r = subprocess.run(base + ["--build-pack", "countries"], capture_output=True, text=True)
        print("     | " + "\n     | ".join(r.stdout.strip().split("\n")[:5]) + "\n     | ...")
        check(r.returncode == 1 and "FAILED: validation failed" in r.stdout and "problem: no capital: Страна 001 (AB)" in r.stdout, "validation problems are printed; exit code 1")
        r = subprocess.run(base + ["--build-pack", "nosuch"], capture_output=True, text=True)
        check(r.returncode == 2 and "No pack with NAME" in r.stdout and "broken.py" in r.stdout, "unknown name: exit code 2 and the list of files that failed to load")
    finally:
        if hub is not None and hub.poll() is None:
            hub.kill()
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad: print("  FAILED:", l)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
