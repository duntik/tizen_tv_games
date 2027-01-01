#!/usr/bin/env python3
"""«Кадр» on LG: the pack kadr_films built by the TV's own service (lg/service/packs.js + packs/kadr_films.js) against the
fake TMDB (kadr/tests/fake_tmdb.py on 127.0.0.1:8941), compared with the home hub's Python builder on the same data.

  1. parity: the JS and Python builders give the same pack (items, fields, stats) — full, incremental (frames reused),
     time budget 0, max_items + exclude_ids; validate() finds the same problems
  2. keys: none -> NO_TMDB_KEY, wrong -> BAD_TMDB_KEY (key never echoed), v4 token, TMDB_API_KEY, lg-service.json "tmdb",
     kadr_config.json next to the service
  3. the service (main.js on 8940, standalone): /packs status error NO_TMDB_KEY -> key -> POST rebuild -> building with
     progress -> ok; pack JSON (ETag 304, gzip); restart reuses the cache (no TMDB requests); expired -> rebuild with the
     frames reused; a build cut short resumes its frames; the key never appears in /packs or the service log
  4. the game page (kadr/src) against the TV service: «нет ключа» -> «собираются… кадры N из M» -> «N фильмов»

    python3 lg/tests/kadr_pack.py          (needs node, python3 + Pillow + playwright)
"""
import gzip, json, os, re, shutil, signal, subprocess, sys, tempfile, time, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "kadr" / "tests"))
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
import common  # noqa: E402
from common import check, passed, start_tmdb, stop_hub, tmdb_stats, write_config, TMDB, HUB, PORT  # noqa: E402

NODE = os.environ.get("LG_NODE", "node")
SVC = ROOT / "build" / "lg" / "com.duntik.lg.kadr" / "service"
PY_SERVER = ROOT / "party" / "server.py"
PY_PACKS = ROOT / "kadr" / "packs"


def clean_env(extra=None):
    env = dict(os.environ)
    for k in ("TMDB_API_KEY", "TMDB_READ_TOKEN", "TMDB_API_BASE", "KADR_CONFIG"):
        env.pop(k, None)
    env.update(extra or {})
    return env


def py_build(cfg, data_dir):
    os.makedirs(data_dir, exist_ok=True)
    out = os.path.join(data_dir, "py-out.json")
    p = subprocess.run([sys.executable, str(PY_SERVER), "--build-pack", "kadr_films", "--packs-dir", str(PY_PACKS), "--data-dir", data_dir,
                        "--out", out, "--fetch-interval", "0", "--fetch-retries", "1"], capture_output=True, text=True,
                       env=clean_env({"KADR_CONFIG": cfg}), timeout=180)
    data = json.load(open(out, encoding="utf-8")) if os.path.isfile(out) else None
    if os.path.isfile(out):
        os.remove(out)
    return p.returncode, p.stdout + p.stderr, data


def js_build(cfg, previous=None, svc=SVC, env_extra=None, data_dir=None):
    fd, out = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    os.remove(out)
    env = {"KADR_CONFIG": cfg} if cfg else {}
    env.update(env_extra or {})
    cmd = [NODE, str(svc / "packs.js"), "--build", "kadr_films", "--out", out, "--fetch-interval", "0", "--fetch-retries", "1"]
    if previous:
        cmd += ["--previous", previous]
    if data_dir:
        cmd += ["--data", data_dir]
    p = subprocess.run(cmd, capture_output=True, text=True, env=clean_env(env), timeout=180)
    data = json.load(open(out, encoding="utf-8")) if os.path.isfile(out) else None
    if os.path.isfile(out):
        os.remove(out)
    return p.returncode, p.stdout + p.stderr, data


def diff(a, b):
    if a == b:
        return "same"
    if not a or not b:
        return "one side is empty"
    keys = [k for k in set(a) | set(b) if a.get(k) != b.get(k)]
    if a.get("items") != b.get("items"):
        ia, ib = {i["id"]: i for i in a["items"]}, {i["id"]: i for i in b["items"]}
        d = [k for k in ia if k in ib and ia[k] != ib[k]]
        return "keys %s; items only in python %s, only in js %s, differing %d e.g. %s" % (
            keys, sorted(set(ia) - set(ib))[:5], sorted(set(ib) - set(ia))[:5], len(d), [(ia[k], ib[k]) for k in d[:1]])
    return "keys %s" % keys


def get(path, headers=None):
    req = urllib.request.Request(HUB + path, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def post(path):
    req = urllib.request.Request(HUB + path, data=b"{}", method="POST", headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def entry():
    st, _, body = get("/packs")
    for p in json.loads(body).get("packs", []):
        if p["name"] == "kadr_films":
            return p
    return None


def wait_entry(status, timeout=60, seen=None):
    end = time.time() + timeout
    e = None
    while time.time() < end:
        try:
            e = entry()
            if seen is not None and e and e.get("progress"):
                seen.append(e["progress"])
            if e and e["status"] in status:
                return e
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("pack never reached %s: %s" % (status, e))


def start_service(data_dir, cfg_path, interval="0", svc=SVC):
    env = clean_env({"KADR_CONFIG": cfg_path})
    proc = subprocess.Popen([NODE, str(svc / "main.js"), "--port", str(PORT), "--host", "127.0.0.1", "--res", str(svc / "res"),
                             "--data", data_dir, "--state", os.path.join(data_dir, "state.json"), "--fetch-interval", interval,
                             "--fetch-retries", "1", "--rebuild-interval", "1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    for _ in range(100):
        try:
            with urllib.request.urlopen(HUB + "/health", timeout=0.5) as r:
                if json.load(r).get("ok"):
                    return proc
        except Exception:
            time.sleep(0.05)
    proc.kill()
    raise RuntimeError("the LG service did not start")


def frame_requests():
    """/3/<kind>/<id>/images calls so far (fake_tmdb counts paths with every number as N)"""
    r = tmdb_stats()["requests"]
    return r.get("/N/movie/N/images", 0) + r.get("/N/tv/N/images", 0)


def main():
    subprocess.run([sys.executable, str(ROOT / "lg" / "build.py"), "kadr", "--no-package"], check=True, stdout=subprocess.DEVNULL)
    check((SVC / "packs" / "kadr_films.js").is_file() and (SVC / "packs" / "kadr_films.data.json").is_file(), "the kadr package carries the builder and its data")
    check(json.load(open(SVC / "lg-service.json"))["builders"] == ["kadr_films"], "lg-service.json enables the builder")
    check(not (SVC / "kadr_config.json").exists() and "api_key" not in (SVC / "lg-service.json").read_text(), "a default build has no key")
    quiz = ROOT / "build" / "lg" / "com.duntik.lg.quiz" / "service" / "lg-service.json"
    if quiz.is_file():
        check(json.load(open(quiz)).get("builders", []) == [], "other games build no packs")
    tmdb = start_tmdb()
    svc = None
    tmp = tempfile.mkdtemp(prefix="lg-kadr-")
    try:
        cfg = write_config(os.path.join(tmp, "cfg.json"))

        print("== parity with the home hub's builder (kadr_films.py)")
        code, log, py = py_build(cfg, os.path.join(tmp, "py"))
        check(code == 0 and py, "python build OK" + ("" if code == 0 else ": " + log[-500:]))
        code, log, js = js_build(cfg)
        check(code == 0 and js and "validation: no problems" in log, "JS build OK, validate(): no problems")
        check(py == js, "same pack from both builders (%d items): %s" % (len(js["items"]), diff(py, js)))
        mod = json.load(open(SVC / "packs" / "kadr_films.data.json"))
        meta = json.loads(subprocess.run([NODE, "-e", "var m=require(process.argv[1]);console.log(JSON.stringify({n:m.NAME,t:m.TTL_HOURS,p:m.MAX_PROBLEMS,d:m.DESCRIPTION}))",
                                          str(SVC / "packs" / "kadr_films.js")], capture_output=True, text=True).stdout)
        check(meta == {"n": mod["name"], "t": mod["ttl_hours"], "p": mod["max_problems"], "d": mod["description"]}, "NAME, TTL, MAX_PROBLEMS, DESCRIPTION as in kadr_films.py")

        prev = os.path.join(tmp, "prev.json")
        json.dump(py, open(prev, "w", encoding="utf-8"), ensure_ascii=False)
        os.makedirs(os.path.join(tmp, "py2"))
        shutil.copy(prev, os.path.join(tmp, "py2", "kadr_films.json"))
        before = frame_requests()
        code, log, py2 = py_build(cfg, os.path.join(tmp, "py2"))
        code2, log2, js2 = js_build(cfg, previous=prev)
        after = frame_requests()
        check(code == code2 == 0 and py2 == js2 and js2["stats"]["frames_reused"] == len(js2["items"]), "incremental build: same pack, all frames reused: %s" % diff(py2, js2))
        check(after == before and before >= len(py["items"]), "incremental build: no frame requests (%d before)" % before)

        cfg0 = write_config(os.path.join(tmp, "cfg0.json"), extra={"time_budget_s": 0})
        _, _, py3 = py_build(cfg0, os.path.join(tmp, "py3"))
        _, log3, js3 = js_build(cfg0)
        check(py3 == js3 and js3["stats"]["frames_fetched"] == 0 and "waiting for the next build" in log3, "time budget 0: same pack, main frames only: %s" % diff(py3, js3))
        some = [py["items"][5]["id"], str(py["items"][9]["id"])[1:]]
        cfgx = write_config(os.path.join(tmp, "cfgx.json"), extra={"max_items": 120, "exclude_ids": some})
        _, _, py4 = py_build(cfgx, os.path.join(tmp, "py4"))
        _, _, js4 = js_build(cfgx)
        ids = set(i["id"] for i in js4["items"])
        check(py4 == js4 and len(js4["items"]) <= 120 and py["items"][5]["id"] not in ids and py["items"][9]["id"] not in ids,
              "max_items + exclude_ids (set id and TMDB id): same pack: %s" % diff(py4, js4))

        sys.path.insert(0, str(PY_PACKS))
        import importlib.util
        spec = importlib.util.spec_from_file_location("kf", str(PY_PACKS / "kadr_films.py"))
        kf = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(kf)
        junk = json.loads(json.dumps(py))
        junk["items"][0]["t"] = "Matrix"
        junk["items"][1]["id"] = junk["items"][2]["id"]
        junk["items"][3]["y"] = 3001
        junk["items"][4]["cats"] = ["horror"]
        junk["items"][5]["img"] = ["javascript:alert(1)"]
        junk["items"][6]["t"] = ""; junk["items"][6].pop("te", None)
        junk["items"][7]["te"] = "Ирония"
        junk["items"][8]["ae"] = "x"
        junk["items"][11] = dict(junk["items"][10], id="m99999999")
        jf = os.path.join(tmp, "junk.json")
        json.dump([junk, py, {"version": 2, "items": []}, {"version": 1, "img_base": "ftp://x", "items": py["items"][:10]}], open(jf, "w"), ensure_ascii=False)
        out = subprocess.run([NODE, "-e", "var m=require(process.argv[1]);var d=require(process.argv[2]);console.log(JSON.stringify(d.map(m.validate)))",
                              str(SVC / "packs" / "kadr_films.js"), jf], capture_output=True, text=True).stdout
        js_probs = json.loads(out)
        py_probs = [kf.validate(x) for x in json.load(open(jf))]
        check(js_probs == py_probs and len(js_probs[0]) >= 9, "validate(): the same problems as kadr_films.py (%d on junk)" % len(js_probs[0]))

        print("== keys")
        code, log, d = js_build(os.path.join(tmp, "missing.json"))
        check(code == 1 and d is None and "NO_TMDB_KEY" in log, "no key: NO_TMDB_KEY")
        bad = write_config(os.path.join(tmp, "bad.json"), key="wrongkey77")
        code, log, d = js_build(bad)
        check(code == 1 and "BAD_TMDB_KEY" in log and "wrongkey77" not in log, "wrong key: BAD_TMDB_KEY, the key is not echoed")
        tok = write_config(os.path.join(tmp, "tok.json"), key="eyJtest.token.value")
        code, log, d = js_build(tok)
        check(code == 0 and d == js, "a v4 read token pasted as api_key works (Bearer)")
        code, log, d = js_build(None, env_extra={"TMDB_API_KEY": "testkey", "TMDB_API_BASE": TMDB + "/3"})
        check(code == 0 and d == js, "key from the TMDB_API_KEY environment variable")
        alt = Path(tmp) / "svc-alt"
        shutil.copytree(str(SVC), str(alt))
        lgs = json.load(open(alt / "lg-service.json"))
        lgs["tmdb"] = {"api_key": "testkey", "api_base": TMDB + "/3", "time_budget_s": 120}
        json.dump(lgs, open(alt / "lg-service.json", "w"))
        code, log, d = js_build(None, svc=alt)
        check(code == 0 and d == js, "key from lg-service.json {\"tmdb\": {\"api_key\": …}}")
        json.dump({"api_key": "testkey", "api_base": TMDB + "/3", "time_budget_s": 120}, open(alt / "kadr_config.json", "w"))
        lgs.pop("tmdb")
        json.dump(lgs, open(alt / "lg-service.json", "w"))
        code, log, d = js_build(None, svc=alt)
        check(code == 0 and d == js, "key from kadr_config.json next to the service")
        (alt / "kadr_config.json").write_text("[1, 2]")
        code, log, d = js_build(None, svc=alt)
        check(code == 1 and "NO_TMDB_KEY" in log, "kadr_config.json that is not an object: NO_TMDB_KEY")

        print("== the service on the TV (main.js), no key yet")
        data = os.path.join(tmp, "tv")
        os.makedirs(data)
        cfg_tv = os.path.join(tmp, "tv-cfg.json")          # does not exist yet
        svc = start_service(data, cfg_tv)
        e = wait_entry(("error",), 10)
        check("NO_TMDB_KEY" in (e.get("last_error") or "") and e["built_on"] == "tv", "/packs: status error, NO_TMDB_KEY")
        st, _, body = get("/packs/kadr_films.json")
        check(st == 404 and json.loads(body)["error"] == "not_built" and "NO_TMDB_KEY" in json.loads(body)["last_error"], "pack JSON: 404 not_built with the reason")
        write_config(cfg_tv, key="wrongkey77")
        st, r = post("/packs/kadr_films/rebuild")
        check(st == 202 and r["queued"], "POST rebuild: 202 queued")
        time.sleep(0.3)
        e = wait_entry(("error",), 10)
        check("BAD_TMDB_KEY" in (e.get("last_error") or ""), "wrong key: /packs says BAD_TMDB_KEY")
        st, r = post("/packs/kadr_films/rebuild")
        check(st in (202, 429), "a second rebuild right away: %d" % st)
        stop_hub(svc)

        print("== the key added: build with progress")
        write_config(cfg_tv)
        svc = start_service(data, cfg_tv, interval="0.004")
        seen = []
        st, r = post("/packs/kadr_films/rebuild")
        check(st == 202, "POST rebuild accepted")
        e = wait_entry(("ok",), 90, seen)
        steps = set(p["step"] for p in seen)
        check(e["count"] == len(js["items"]) and e["last_error"] is None, "built on the TV: %d items" % e["count"])
        check({"lists", "search", "frames"} <= steps and all(0 <= p["done"] <= p["total"] for p in seen), "progress while building: %s" % sorted(steps))
        st, hd, body = get("/packs/kadr_films.json")
        tvdata = json.loads(body)
        check(st == 200 and tvdata == js, "pack JSON from the TV = the JS CLI build = the Python build")
        st2, _, _ = get("/packs/kadr_films.json", {"If-None-Match": hd["ETag"]})
        st3, hd3, body3 = get("/packs/kadr_films.json", {"Accept-Encoding": "gzip"})
        check(st2 == 304 and st3 == 200 and hd3.get("Content-Encoding") == "gzip" and json.loads(gzip.decompress(body3)) == js, "ETag 304 and gzip")
        health = json.loads(get("/health")[2])
        check("kadr_films" in health["packs"], "/health lists the pack")
        cached = os.path.join(data, "packs", "kadr_films.json")
        check(os.path.isfile(cached) and json.load(open(cached, encoding="utf-8")) == js, "cached in <data dir>/packs/kadr_films.json")
        _, _, logtext = get("/lab/log")
        _, _, idx = get("/packs")
        check(b"testkey" not in logtext and b"wrongkey77" not in logtext and b"testkey" not in idx and b"api_key" not in logtext,
              "the key is in neither the service log nor /packs")
        stop_hub(svc)

        print("== restart: the cache is reused")
        n0 = sum(tmdb_stats()["requests"].values())
        svc = start_service(data, cfg_tv)
        time.sleep(2.5)
        e = entry()
        st, _, body = get("/packs/kadr_films.json")
        n1 = sum(tmdb_stats()["requests"].values())
        check(e["status"] == "ok" and st == 200 and json.loads(body) == js and n1 == n0 + 1, "fresh cache: served at once, no TMDB requests (%d)" % (n1 - n0 - 1))
        stop_hub(svc)

        print("== expired: rebuilt, frames reused")
        mp = os.path.join(data, "packs", "kadr_films.meta.json")
        m = json.load(open(mp))
        m["built_at"] -= 25 * 3600
        json.dump(m, open(mp, "w"))
        imgs0 = frame_requests()
        svc = start_service(data, cfg_tv)
        st, hd, body = get("/packs/kadr_films.json")          # the first request starts the rebuild
        check(st == 200 and int(hd["X-Pack-Built-At"]) == int(m["built_at"]) and json.loads(body) == js, "expired: the old copy is served while it is rebuilt")
        e = wait_entry(("ok",), 60)
        imgs1 = frame_requests()
        new = json.loads(get("/packs/kadr_films.json")[2])
        check(e["age_hours"] < 0.1 and imgs1 == imgs0 and new["stats"]["frames_reused"] == len(new["items"]), "rebuilt after 24 h, no frame requests")
        stop_hub(svc)

        print("== a build cut short resumes its frames")
        data2 = os.path.join(tmp, "tv2")
        os.makedirs(data2)
        svc = start_service(data2, cfg_tv, interval="0.01")
        end = time.time() + 60
        while time.time() < end:
            e = entry()
            if e.get("progress") and e["progress"]["step"] == "frames" and e["progress"]["done"] > 150:
                break
            time.sleep(0.05)
        svc.send_signal(signal.SIGKILL); svc.wait()
        scratch = os.path.join(data2, "packs", "kadr_films.scratch.json")
        saved = len(json.load(open(scratch))["frames"]) if os.path.isfile(scratch) else 0
        check(saved >= 140, "the frames found so far are on disk: %d" % saved)
        imgs0 = frame_requests()
        svc = start_service(data2, cfg_tv)
        e = wait_entry(("ok",), 60)
        imgs1 = frame_requests()
        new = json.loads(get("/packs/kadr_films.json")[2])
        check(new["stats"]["frames_reused"] == saved and imgs1 - imgs0 == len(new["items"]) - saved, "next start: %d frames reused, %d fetched" % (saved, imgs1 - imgs0))
        check(not os.path.isfile(scratch), "scratch removed after a good build")
        check(new["items"] == js["items"], "the resumed pack has the same items")
        m = json.load(open(os.path.join(data2, "packs", "kadr_films.meta.json")))
        check(m.get("waiting") == 0 and e["ttl_hours"] == 24, "nothing waiting: refreshed daily")
        stop_hub(svc)

        cfg0tv = write_config(os.path.join(tmp, "tv0.json"), extra={"time_budget_s": 0})
        data3 = os.path.join(tmp, "tv3")
        os.makedirs(data3)
        svc = start_service(data3, cfg0tv)
        e = wait_entry(("ok",), 60)
        check(e["ttl_hours"] == 2, "films still waiting for frames: next build after 2 h (ttl %s)" % e["ttl_hours"])
        stop_hub(svc); svc = None

        print("== the game page against the TV service")
        game_page(tmp)
    finally:
        stop_hub(svc)
        stop_hub(tmdb)
        shutil.rmtree(tmp, ignore_errors=True)
    print("\n%d checks passed" % len(passed))


def game_page(tmp):
    from playwright.sync_api import sync_playwright
    from common import tv_page, attach, ok, errors
    data = os.path.join(tmp, "tv-ui")
    os.makedirs(data)
    cfg = os.path.join(tmp, "ui-cfg.json")
    svc = start_service(data, cfg, interval="0.02")
    try:
        wait_entry(("error",), 10)
        with sync_playwright() as p:
            b = p.chromium.launch()
            ctx, tv = tv_page(b)
            tv.add_init_script("window.LG_INFO = {app: 'com.duntik.lg.kadr', service: 'com.duntik.lg.kadr.hub'};")
            attach(tv, tolerate_hub=True)
            tv.goto((ROOT / "kadr" / "src" / "index.html").as_uri() + "?lang=ru")
            tv.wait_for_timeout(2500)
            ok(tv, "setup"); tv.wait_for_timeout(1500)

            def status():
                return tv.evaluate("() => document.querySelector('.setup-status').innerText")

            def wait_for(text, t):
                end = time.time() + t
                while time.time() < end:
                    if text in status():
                        return True
                    time.sleep(0.1)
                return False
            check("нет ключа TMDB в этой сборке для LG" in status(), "setup on LG: «нет ключа TMDB в этой сборке для LG»")
            check("build_kadr_private.sh" in tv.inner_text("body"), "setup on LG: how to build with the key")
            tv.screenshot(path=str(ROOT / "build" / "lg" / "kadr-setup-nokey.png"))
            write_config(cfg)
            ok(tv, "check")
            check(wait_for("кадры ", 30), "while building: «собираются… кадры N из M»")
            tv.screenshot(path=str(ROOT / "build" / "lg" / "kadr-setup-building.png"))
            check(wait_for(" фильм", 60), "after the build the TV loads it by itself: %s" % status())
            ctx.close()
            b.close()
        check(not [e for e in errors if "pageerror" in e], "no page errors: %s" % errors[:3])
    finally:
        stop_hub(svc)


if __name__ == "__main__":
    main()
