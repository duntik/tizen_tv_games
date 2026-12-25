#!/usr/bin/env python3
"""Pack «kadr_films» against the fake TMDB (tests/fake_tmdb.py on 127.0.0.1:8941), built through the hub's own CLI
(`server.py --build-pack`) and by a running hub (8940): shape, filters, auth, incremental build, time budget,
validate(), and the hub's /packs status that the TV reads (no key → NO_TMDB_KEY; key added → rebuild → ok).

    python3 tests/test_pack.py
"""
import json, os, re, subprocess, sys, tempfile, time, urllib.request, urllib.error, importlib.util
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *

SERVER = str(PARTY / "server.py")
PACKS = str(ROOT / "packs")


def cli(cfg_path, data_dir, extra=None, env_extra=None):
    out = os.path.join(data_dir, "out.json")
    env = dict(os.environ)
    env["KADR_CONFIG"] = cfg_path
    for k in ("TMDB_API_KEY", "TMDB_READ_TOKEN", "TMDB_API_BASE"):
        env.pop(k, None)
    env.update(env_extra or {})
    p = subprocess.run([sys.executable, SERVER, "--build-pack", "kadr_films", "--packs-dir", PACKS, "--data-dir", data_dir,
                        "--out", out, "--fetch-interval", "0", "--fetch-retries", "1"] + (extra or []),
                       capture_output=True, text=True, env=env, timeout=120)
    data = None
    if os.path.isfile(out):
        with open(out, encoding="utf-8") as f:
            data = json.load(f)
        os.remove(out)
    return p.returncode, p.stdout + p.stderr, data


def load_module():
    spec = importlib.util.spec_from_file_location("kadr_films_t", str(ROOT / "packs" / "kadr_films.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main():
    tmdb = start_tmdb()
    hub = None
    try:
        tmp = tempfile.mkdtemp(prefix="kadr-pack-")
        data_dir = os.path.join(tmp, "data")
        os.makedirs(data_dir)
        cfg = write_config(os.path.join(tmp, "cfg.json"))

        print("== build through the hub CLI")
        code, log, data = cli(cfg, data_dir)
        check(code == 0 and data, "CLI build succeeds (exit %d)" % code)
        check("validation: no problems" in log, "validate(): no problems on a good build")
        items = data["items"]
        check(data["version"] == 1 and data["source"] == "tmdb" and data["img_base"].startswith("http://127.0.0.1:8941/t/p/"), "shape: version 1, img_base from /configuration")
        check("not endorsed or certified by TMDB" in data["attribution"], "attribution text carried in the pack")
        check(250 <= len(items) <= 800, "items: %d" % len(items))
        check(all(re.search("[а-яё]", it["t"], re.I) or (not it["t"] and it.get("te")) for it in items), "every title is Russian (or empty for English-only films)")
        ru_items = [it for it in items if it["t"]]
        en_items = [it for it in items if it.get("te")]
        check(len(ru_items) >= 250 and len(en_items) >= 250, "both languages: %d Russian, %d English titles" % (len(ru_items), len(en_items)))
        check(all(re.search("[A-Za-z]", it["te"]) and not re.search("[а-яё]", it["te"], re.I) for it in en_items), "English titles are Latin (Cyrillic «translations» dropped)")
        check(any(it["t"] and not it.get("te") for it in items), "Russian films without an English title stay (Russian game only)")
        check(data["stats"]["seeds_en_found"] == data["stats"]["seeds_en"] == 108, "all 108 curated English films found: %d" % data["stats"]["seeds_en_found"])
        m0 = load_module()
        leaks = []
        for it in en_items:
            if not it.get("de"):
                continue
            tw = [w for w in m0.norm(it["te"]).split(" ") if len(w) >= 4 and w not in ("the", "and")]
            for w in tw:
                if any(d.startswith(w[:max(4, len(w) - 2)]) for d in m0.norm(it["de"]).split(" ")):
                    leaks.append(it["te"])
        check(not leaks, "English plot lines never name the title: %s" % leaks[:3])
        check(sum(1 for it in en_items if it.get("de")) >= 150, "English plot lines: %d (curated + overviews)" % sum(1 for it in en_items if it.get("de")))
        by_te = {it["te"]: it for it in en_items}
        check(by_te.get("Paddington") and by_te["Paddington"]["y"] == 2014 and "british" in by_te["Paddington"]["cats"] and by_te["Paddington"]["de"].startswith("A polite young bear"), "curated English film: year, British category, plot line")
        check("Zootropolis" in by_te["Zootopia"]["ae"], "curated English accepted answers carried into ae")
        check(not any("Описание" in (it.get("de") or "") for it in items), "no Russian overview used as an English plot line")
        check(all(it["img"] and all(re.match(r"^/[mt]\d+_\d\.jpg$", p) for p in it["img"]) for it in items), "frames: only text-free 16:9 backdrops (no _text / _tall / main)")
        check(all(len(it["img"]) <= 6 for it in items), "at most 6 frames per film")
        st = tmdb_stats()
        check(set(x for x in st["image_lang"] if x is not None) == {"null"}, "images requested with include_image_language=null")
        cats = data["stats"]["cats"]
        check(all(cats.get(c, 0) >= 20 for c in ("soviet", "cartoons", "hollywood", "british", "series", "kids", "russian", "newyear")), "every category filled: %s" % cats)
        check(data["stats"]["seeds_found"] == data["stats"]["seeds"] == 120, "all 120 curated films found by title + year")
        by_t = {it["t"]: it for it in items if it["t"]}
        irony = by_t.get("Ирония судьбы, или С лёгким паром!")
        check(irony and "newyear" in irony["cats"] and "soviet" in irony["cats"] and irony["y"] == 1975 and irony.get("d"), "curated film: categories, year and plot line merged")
        check("Губка Боб" in by_t["Губка Боб Квадратные Штаны"]["alt"], "curated accepted answers carried into alt")
        check(by_t["Шерлок"]["k"] == "tv", "series stay series")
        by_t = {it["t"]: it for it in items if it["t"]}
        check(all(it["k"] in ("movie", "tv") and it["id"][0] == it["k"][0] for it in items), "ids: m<id> / t<id>")
        sys.path.insert(0, str(ROOT / "tests"))
        import fake_tmdb
        horror = set("m%d" % c["id"] for c in fake_tmdb.CAT if 27 in c["genres"])
        rated = set("m%d" % c["id"] for c in fake_tmdb.CAT if c["cert"] == "R" and not c["seed"])
        check(not horror & set(it["id"] for it in items), "no horror films (without_genres=27)")
        check(not rated & set(it["id"] for it in items if "hollywood" in it["cats"]), "no R-rated films in Hollywood (certification.lte=PG-13)")
        series_crime = [it for it in items if it["k"] == "tv" and it["id"] in set("t%d" % c["id"] for c in fake_tmdb.CAT if 80 in c["genres"] and not c["seed"])]
        check(not series_crime, "no crime series from the popularity lists")
        check(len(json.dumps(data, ensure_ascii=False)) < 1500000, "small enough for the TV's localStorage cache")

        print("== incremental rebuild (frames reused from the previous build)")
        with open(os.path.join(data_dir, "kadr_films.json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        before = tmdb_stats()["requests"].get("/3/movie/N/images", 0)
        code, log, data2 = cli(cfg, data_dir)
        after = tmdb_stats()["requests"].get("/3/movie/N/images", 0)
        check(code == 0 and len(data2["items"]) == len(items), "second build OK")
        check(after == before and data2["stats"]["frames_reused"] == len(items), "no frame requests on a rebuild (%d reused)" % data2["stats"]["frames_reused"])
        os.remove(os.path.join(data_dir, "kadr_films.json"))

        print("== time budget exhausted: films keep their main frame, the next build completes them")
        cfg0 = write_config(os.path.join(tmp, "cfg0.json"), extra={"time_budget_s": 0})
        code, log, data3 = cli(cfg0, data_dir)
        check(code == 0 and data3["stats"]["frames_fetched"] == 0, "budget 0: no frame requests")
        check(all(it["img"] and it["img"][0].endswith("_main.jpg") for it in data3["items"] if "ix" not in it), "budget 0: each film has its main backdrop")
        check("waiting for the next build" in log, "log says what is left for the next build")

        print("== key problems")
        code, log, d = cli(os.path.join(tmp, "missing.json"), data_dir)
        check(code == 1 and d is None and "NO_TMDB_KEY" in log, "no key: build fails with NO_TMDB_KEY")
        bad = write_config(os.path.join(tmp, "bad.json"), key="wrong")
        code, log, d = cli(bad, data_dir)
        check(code == 1 and "BAD_TMDB_KEY" in log and "wrong" not in log.replace("wrong.json", ""), "bad key: BAD_TMDB_KEY, the key is not echoed")
        tok = write_config(os.path.join(tmp, "tok.json"), key="eyJtest.token.value")
        code, log, d = cli(tok, data_dir)
        check(code == 0 and d and len(d["items"]) == len(items), "a v4 read token pasted as api_key works (Bearer)")
        code, log, d = cli(os.path.join(tmp, "missing.json"), data_dir, env_extra={"TMDB_API_KEY": "testkey", "TMDB_API_BASE": TMDB + "/3"})
        check(code == 0 and d, "key from the TMDB_API_KEY environment variable")

        print("== validate()")
        m = load_module()
        check(m.validate(data) == [], "validate: good data")
        junk = json.loads(json.dumps(data))
        junk["items"][0]["t"] = "Matrix"
        junk["items"][1]["id"] = junk["items"][2]["id"]
        junk["items"][3]["y"] = 3001
        junk["items"][4]["cats"] = ["horror"]
        junk["items"][5]["img"] = ["javascript:alert(1)"]
        junk["items"][6]["t"] = ""; junk["items"][6].pop("te", None)
        junk["items"][7]["te"] = "Ирония"
        probs = m.validate(junk)
        for word in ("no Russian title", "no title", "bad English title", "duplicate id", "bad year", "bad categories", "bad frame paths"):
            check(any(word in p for p in probs), "validate catches: " + word)
        check(m.validate({"version": 2, "items": []}) == ["wrong shape or version"], "validate: wrong version")
        check(any("too few" in p for p in m.validate({"version": 1, "img_base": "http://x/", "items": data["items"][:10]})), "validate: too few items")

        print("== running hub: status the TV reads")
        hub = start_hub(key=None)
        e = wait_pack(("error",))
        check("NO_TMDB_KEY" in (e.get("last_error") or ""), "hub without a key: /packs shows status error with NO_TMDB_KEY")
        try:
            urllib.request.urlopen(HUB + "/packs/kadr_films.json", timeout=3)
            got = 200
        except urllib.error.HTTPError as err:
            got = err.code
        check(got == 404, "pack JSON is 404 not_built meanwhile")
        # add the key and ask for a rebuild — what «Проверить» on the TV does
        write_config(os.path.join(hub.tmp, "none.json"))
        req = urllib.request.Request(HUB + "/packs/kadr_films/rebuild", data=b"{}", method="POST", headers={"Content-Type": "text/plain"})
        with urllib.request.urlopen(req, timeout=3) as r:
            check(r.status == 202, "POST rebuild accepted")
        e = wait_pack(("ok",), 30)
        check(e["count"] >= 250, "after the key is added the hub builds the pack: %d items" % e["count"])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
