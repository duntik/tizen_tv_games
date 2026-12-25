#!/usr/bin/env python3
"""Pack builder test against a local fake SPARQL endpoint (the real Wikidata
service is not reachable from the build sandbox).   python3 tests/test_pack.py

Starts a fake endpoint on 127.0.0.1:<free port> that answers each hl_facts query with
canned rows in the exact JSON shape of query.wikidata.org, including junk, then
runs the hub's own `--build-pack` CLI on packs/hl_facts.py."""
import copy, importlib.util, json, os, random, re, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SERVER = os.path.join(os.path.dirname(ROOT), "party", "server.py")
FAKE_PORT = 0                                  # any free port (it is a fake SPARQL endpoint, not a hub)
OUT = os.path.join(tempfile.mkdtemp(prefix="hl-pack-"), "hl_facts.json")
results = []
hits = []
commons_hits = []


def commons_answer(titles):
    """Fake commons.wikimedia.org/w/api.php (prop=imageinfo, iiprop=extmetadata, formatversion=2) for the canned photos
    «Pic N.jpg»: N % 12 == 0 an author in HTML, 4 public domain without an author, 8 no metadata at all."""
    pages = []
    for t in titles:
        n = int(re.sub(r"\D", "", t) or 0)
        page = {"ns": 6, "title": t, "imagerepository": "shared"}
        if n % 12 == 0:
            page["imageinfo"] = [{"extmetadata": {
                "Artist": {"value": '<a href="//commons.wikimedia.org/wiki/User:Ph%d" title="User:Ph%d">Photo&nbsp;Grapher <b>%d</b></a>' % (n, n, n), "source": "commons-desc-page"},
                "LicenseShortName": {"value": "CC BY-SA 4.0", "source": "commons-desc-page", "hidden": ""},
                "UsageTerms": {"value": "Creative Commons Attribution-Share Alike 4.0", "source": "commons-desc-page", "hidden": ""}}}]
        elif n % 12 == 4:
            page["imageinfo"] = [{"extmetadata": {"LicenseShortName": {"value": "Public domain", "source": "commons-desc-page", "hidden": ""}}}]
        else:
            page["missing"] = True
        pages.append(page)
    return {"batchcomplete": True, "query": {"pages": pages}}


def check(cond, label, extra=""):
    results.append(bool(cond))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra and not cond) else ""), flush=True)


def uri(q): return {"type": "uri", "value": "http://www.wikidata.org/entity/" + q}
def lit(v, lang="ru"): return {"type": "literal", "xml:lang": lang, "value": v}
def num(v, t="decimal"): return {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#" + t, "value": str(v)}


RANGES = {"country_pop": (40000, 1.4e9), "country_area": (60, 1.7e7), "city_pop": (4e5, 3e7), "mountains": (900, 8849),
          "buildings": (30, 828), "rivers": (80, 6650), "films": (1925, 2023), "cities_founded": (800, 1960), "people_born": (1300, 1990)}


def canned(cat, query):
    rnd = random.Random(cat + str(len(query)))
    lo, hi = RANGES[cat]
    rows = []
    base = abs(hash(cat + str(len(query)))) % 100000 * 100 if False else (sorted(RANGES).index(cat) * 100000 + len(query) % 50 * 1000)
    n = 8 if cat == "city_pop" else 70
    for i in range(n):
        if cat in ("films", "cities_founded", "people_born"):
            v = rnd.randint(int(lo), int(hi))
        else:
            v = lo * (hi / lo) ** rnd.random()
        row = {"item": uri("Q%d" % (base + i)), "itemLabel": lit("%s объект %d-%d" % (cat[:3], len(query) % 50, i)),
               "v": num(round(v, 3) if cat not in ("films", "cities_founded", "people_born") else v, "decimal"),
               "sl": num(40 + i, "integer")}
        if i % 5 != 4:                                   # most items have an English label too
            row["itemEn"] = lit("%s thing %d-%d" % (cat[:3], len(query) % 50, i) + ("'s" if i == 2 else ""), "en")
        if i == 6:
            row["itemEn"] = lit("Объект по-английски", "en")    # Cyrillic in the English label: dropped
        if i == 7:
            row["itemEn"] = lit(row["itemEn"]["value"].replace("-7", "-1") if "itemEn" in row else "x", "en")   # English name of item 1 again
        if i % 3 == 0:
            row["subLabel"] = lit("Страна %d" % (i % 7))
            row["subEn"] = lit("Country %d" % (i % 7), "en")
        if i % 4 == 0:
            row["img"] = {"type": "uri", "value": "http://commons.wikimedia.org/wiki/Special:FilePath/Pic%%20%d.jpg" % i}
        rows.append(row)
    first = rows[0]
    # junk the pack must drop or merge:
    dup = copy.deepcopy(first); dup["v"] = num(float(first["v"]["value"]) * 1.01); dup["subLabel"] = lit("Другая страна"); rows.append(dup)       # same item, 2nd value
    same_name = copy.deepcopy(rows[1]); same_name["item"] = uri("Q%d" % (base + 900)); same_name["sl"] = num(1, "integer"); rows.append(same_name)  # same name, other item
    rows.append({"item": uri("Q%d" % (base + 901)), "itemLabel": lit("Mount Something"), "v": first["v"], "sl": num(99, "integer")})                # Latin label
    rows.append({"item": uri("Q%d" % (base + 902)), "itemLabel": lit("Q%d" % (base + 902)), "v": first["v"], "sl": num(99, "integer")})             # bare Q-id
    rows.append({"item": uri("Q%d" % (base + 903)), "itemLabel": lit("Нелепое значение"), "v": num(hi * 50), "sl": num(99, "integer")})             # absurd
    rows.append({"item": uri("Q%d" % (base + 904)), "itemLabel": lit("Без значения"), "sl": num(99, "integer")})                                    # unbound ?v
    rows.append({"item": uri("Q%d" % (base + 905)), "itemLabel": lit("Картинка не с Викисклада"), "v": first["v"], "sl": num(98, "integer"),
                 "img": {"type": "uri", "value": "http://evil.example/x.jpg"}})
    return {"head": {"vars": ["item", "itemLabel", "itemEn", "v", "sl", "subLabel", "subEn", "img"]}, "results": {"bindings": rows}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        q = (parse_qs(body).get("query") or [""])[0]
        m = re.search(r"# hl:(\w+)", q)
        cat = m.group(1) if m else "?"
        hits.append((cat, q, self.headers.get("User-Agent")))
        if cat == "people_born" and "Q36834" in q:          # one people group "times out"
            self.send_response(500); self.end_headers(); self.wfile.write(b"timeout"); return
        doc = json.dumps(canned(cat, q)).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(doc)))
        self.end_headers(); self.wfile.write(doc)
    def do_GET(self):
        u = urlparse(self.path)
        if u.path != "/w/api.php":
            return self.do_POST()
        q = parse_qs(u.query)
        commons_hits.append((q, self.headers.get("User-Agent")))
        doc = json.dumps(commons_answer((q.get("titles") or [""])[0].split("|"))).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(doc)))
        self.end_headers(); self.wfile.write(doc)


def main():
    global FAKE_PORT
    srv = ThreadingHTTPServer(("127.0.0.1", FAKE_PORT), Fake)
    FAKE_PORT = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        p = subprocess.run([sys.executable, SERVER, "--packs-dir", os.path.join(ROOT, "packs"), "--build-pack", "hl_facts", "--out", OUT,
                            "--sparql-url", "http://127.0.0.1:%d/sparql" % FAKE_PORT,
                            "--commons-api-url", "http://127.0.0.1:%d/w/api.php" % FAKE_PORT, "--fetch-interval", "0", "--fetch-retries", "1",
                            "--fetch-backoff", "0.05", "--data-dir", os.path.dirname(OUT)], capture_output=True, text=True, timeout=120)
    finally:
        srv.shutdown()
    print(p.stdout[-2500:]); print(p.stderr[-1500:])
    check(p.returncode == 0, "hub CLI builds hl_facts with exit code 0", p.returncode)
    data = json.load(open(OUT, encoding="utf-8"))
    cats = {c["id"]: c for c in data["categories"]}
    check(data["version"] == 1 and re.match(r"^\d{4}-\d\d-\d\d$", data["built"]), "version 1 and a build date")
    check(set(cats) == {"country_pop", "country_area", "mountains", "buildings", "rivers", "films", "cities_founded", "people_born"},
          "8 categories built; city_pop (too few rows) left out", sorted(cats))
    check(len([h for h in hits if h[0] == "people_born"]) >= 5 and len(cats["people_born"]["items"]) >= 25, "people: one failed query group is tolerated")
    check(all(h[2] and "tvgames" in h[2] for h in hits), "every request carries the hub User-Agent")
    check(all("rdfs:label ?itemLabel" in h[1] and 'LANG(?itemLabel) = "ru"' in h[1] for h in hits), "every query asks for Russian labels")
    names = [it["name"] for c in cats.values() for it in c["items"]]
    check(not any(n in ("Mount Something", "Нелепое значение", "Без значения") or re.match(r"^Q\d+$", n) for n in names), "junk rows dropped (Latin label, Q-id label, absurd value, no value)")
    for c in cats.values():
        ids = [it["id"] for it in c["items"]]; nm = [it["name"] for it in c["items"]]
        if len(ids) != len(set(ids)) or len(nm) != len(set(nm)):
            check(False, "no duplicate ids / names in " + c["id"]); break
    else:
        check(True, "no duplicate ids or names in any category")
    check(all(len(c["items"]) <= 220 for c in cats.values()) and len(cats["films"]["items"]) > 100, "films merge two queries; categories capped at 220")
    imgs = [it["img"] for c in cats.values() for it in c["items"] if "img" in it]
    check(imgs and all(u.startswith("https://commons.wikimedia.org/wiki/Special:FilePath/") and u.endswith("width=640") for u in imgs), "images: https Commons thumbnails only", imgs[:2])
    check(all(isinstance(it["v"], int) for c in cats.values() for it in c["items"]), "values are integers")

    print("== photo credits (Commons API)")
    with_img = [it for c in cats.values() for it in c["items"] if "img" in it]
    files = set(it["img"] for it in with_img)
    check(commons_hits and all(q.get("prop") == ["imageinfo"] and q.get("iiprop") == ["extmetadata"] and len(q["titles"][0].split("|")) <= 50 for q, ua in commons_hits),
          "credits are asked from the Commons API (imageinfo/extmetadata, at most 50 titles a request)", [(k, v) for q, _ in commons_hits[:1] for k, v in q.items()])
    asked = set(t for q, _ in commons_hits for t in q["titles"][0].split("|"))
    check(len(asked) == len(files) and sum(len(q["titles"][0].split("|")) for q, _ in commons_hits) == len(files), "each distinct photo is asked about once (%d files)" % len(files), len(asked))
    check(all(ua and "tvgames" in ua for _, ua in commons_hits), "Commons requests carry the hub User-Agent")
    credited = [it for it in with_img if "credit" in it]
    check(any(it["credit"] == "Photo Grapher 0 · CC BY-SA 4.0" for it in credited), "author from HTML + licence: «Photo Grapher 0 · CC BY-SA 4.0»", [it["credit"] for it in credited][:3])
    check(any(it["credit"] == "Public domain" for it in credited), "public domain without an author: just «Public domain»")
    check(credited and len(credited) < len(with_img) and all(int(re.search(r"Pic%20(\d+)", it["img"]).group(1)) % 12 in (0, 4) for it in credited),
          "photos Commons has no metadata for stay without a credit (%d of %d credited)" % (len(credited), len(with_img)))
    check(not any("credit" in it for c in cats.values() for it in c["items"] if "img" not in it), "no credit without a photo")
    first_m = [it for it in cats["mountains"]["items"] if it["id"].endswith("00000") or True][0]
    check(any(it.get("sub", "").startswith("впадает: ") for it in cats["rivers"]["items"]), "rivers get the «впадает: …» subtitle")
    check(all(set(c.keys()) == {"id", "title", "q", "measure", "hi", "lo", "fmt", "asof", "gap", "items",
                                "title_en", "q_en", "measure_en", "hi_en", "lo_en", "asof_en"} for c in cats.values()), "category shape is exactly the documented one (with the English twins)")

    print("== English (BRIEF3)")
    check(all("rdfs:label ?itemEn" in h[1] and 'LANG(?itemEn) = "en"' in h[1] and "?itemEn" in h[1].split("WHERE")[0] for h in hits), "every query selects optional English labels")
    check(all("?subEn" in h[1].split("WHERE")[0] for h in hits if "?subLabel" in h[1].split("WHERE")[0]), "queries with a subtitle also select its English label")
    en_items = [it for c in cats.values() for it in c["items"] if "name_en" in it]
    check(len(en_items) > 300 and all(not re.search("[А-Яа-яЁё]", it["name_en"]) for it in en_items), "English names come through, none Cyrillic", len(en_items))
    check(all("'" not in it["name_en"] for it in en_items) and any("’s" in it["name_en"] for it in en_items), "straight apostrophes become typographic ones")
    for c in cats.values():
        en = [it["name_en"].lower() for it in c["items"] if "name_en" in it]
        if len(en) != len(set(en)):
            check(False, "no duplicate English names in " + c["id"]); break
    else:
        check(True, "no duplicate English names in any category (the less notable item stays Russian-only)")
    check(any(it.get("sub_en", "").startswith("flows into: ") for it in cats["rivers"]["items"]), "rivers get the English «flows into: …» subtitle")
    check(all("sub_en" not in it or "name_en" in it for c in cats.values() for it in c["items"]), "no English subtitle without an English name")
    check(cats["mountains"]["title_en"] == "Mountains" and cats["films"]["hi_en"] == "Later", "English category texts")

    # same shape as the bundled fallback
    bundled = json.loads(subprocess.run(["node", "-e", "var fs=require('fs');global.window=global;eval(fs.readFileSync('%s','utf8')+fs.readFileSync('%s','utf8'));console.log(JSON.stringify(HL_BUNDLED))" % (os.path.join(ROOT, "src", "data-en.js"), os.path.join(ROOT, "src", "data.js"))], capture_output=True, text=True).stdout)
    b = {c["id"]: c for c in bundled["categories"]}
    check(bundled["version"] == data["version"] and all(set(c.keys()) == set(cats["films"].keys()) for c in b.values()), "bundled fallback has the same category shape and version")
    check(all({k: c[k] for k in ("fmt", "hi", "lo", "gap", "hi_en", "lo_en", "title_en")} == {k: cats[i][k] for k in ("fmt", "hi", "lo", "gap", "hi_en", "lo_en", "title_en")} for i, c in b.items()),
          "pack and bundled agree on fmt / labels / gap / English labels for shared categories",
          [(i, k, c[k], cats[i][k]) for i, c in b.items() for k in ("hi_en", "lo_en", "title_en") if c[k] != cats[i][k]][:4])

    # validate(): the bundled data with Q-ids must pass; corrupted data must not
    spec = importlib.util.spec_from_file_location("hl_facts", os.path.join(ROOT, "packs", "hl_facts.py"))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    check(mod.validate(data) == [], "validate() accepts the built pack", mod.validate(data)[:3])
    real = copy.deepcopy(bundled)
    for c in real["categories"]:
        for i, it in enumerate(c["items"]):
            it["id"] = "Q%d" % (i + 1)
    check(mod.validate(real) == [], "validate() accepts the hand-checked starter set (with Q-ids)", mod.validate(real)[:3])

    def broken(fn):
        d = copy.deepcopy(data); fn(d); return mod.validate(d)
    check(broken(lambda d: d["categories"][0]["items"][0].update(name="Q42")), "validate() rejects a Q-id label")
    check(broken(lambda d: d["categories"][0]["items"][0].update(name="Mount Everest")), "validate() rejects a non-Russian label")
    check(broken(lambda d: d["categories"][0]["items"][0].update(name_en="Эверест")), "validate() rejects a Cyrillic English label")
    check(broken(lambda d: d["categories"][0]["items"][0].update(name_en="Q42")), "validate() rejects a Q-id English label")
    check(broken(lambda d: [it.update(name_en="Same") for it in d["categories"][0]["items"][:2]]), "validate() rejects duplicate English names")
    check(broken(lambda d: d["categories"][0].update(title_en="Горы")), "validate() rejects a Russian title_en")
    check(not broken(lambda d: [(it.pop("name_en", None), it.pop("sub_en", None)) for it in d["categories"][0]["items"]]), "items without English are fine")
    check(broken(lambda d: d["categories"][0]["items"][0].update(name="")), "validate() rejects a missing label")
    check(broken(lambda d: d["categories"][0]["items"][0].update(v=10 ** 12)), "validate() rejects an absurd value")
    check(broken(lambda d: d["categories"][0]["items"][0].update(v=None)), "validate() rejects a missing value")
    check(broken(lambda d: d["categories"][0]["items"].append(dict(d["categories"][0]["items"][0]))), "validate() rejects duplicates")
    check(broken(lambda d: d["categories"][0]["items"][0].update(img="http://x/y.jpg")), "validate() rejects a foreign image url")
    img0 = "https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg?width=640"
    check(not broken(lambda d: d["categories"][0]["items"][0].update(img=img0, credit="A · CC BY 4.0")), "validate() accepts a photo credit")
    check(broken(lambda d: d["categories"][0]["items"][0].update(img=img0, credit="<a>A</a>")), "validate() rejects HTML in a photo credit")
    check(broken(lambda d: d["categories"][0]["items"][0].update(img=img0, credit="x" * 81)), "validate() rejects an overlong photo credit")
    check(broken(lambda d: d["categories"][0]["items"][0].update(img=img0, credit=5)), "validate() rejects a credit that is not text")
    check(broken(lambda d: (d["categories"][0]["items"][0].pop("img", None), d["categories"][0]["items"][0].update(credit="A · CC0"))), "validate() rejects a credit without a photo")
    check(broken(lambda d: d["categories"][0].update(fmt="parsecs")), "validate() rejects an unknown fmt")
    check(broken(lambda d: d.update(categories=d["categories"][:2])), "validate() rejects a pack with too few categories")
    check(broken(lambda d: [it.update(v=d["categories"][3]["items"][0]["v"]) for it in d["categories"][3]["items"]]), "validate() rejects a category with no fair pairs")
    print("\n%d checks, %d failed; pack written to %s" % (len(results), results.count(False), OUT))
    return 1 if False in results else 0


if __name__ == "__main__":
    sys.exit(main())
