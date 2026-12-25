#!/usr/bin/env python3
"""Tests of packs/countries.py against canned SPARQL JSON (the real Wikidata service is not
reachable from the build machine). Runs the real hub CLI (--build-pack) against a local fake
SPARQL endpoint on an ephemeral localhost port, then checks build() and validate().

    python3 tests/test_pack.py
"""
import importlib.util, json, os, re, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
SERVER = os.path.join(os.path.dirname(GAME), "party", "server.py")
PACKS = os.path.join(GAME, "packs")
results = []


def check(cond, label, extra=""):
    results.append(bool(cond))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra and not cond) else ""), flush=True)


spec = importlib.util.spec_from_file_location("countries_pack", os.path.join(PACKS, "countries.py"))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)

src = open(os.path.join(GAME, "src", "data-countries.js"), encoding="utf-8").read()
bundled = json.loads(src[src.index("var GEO_COUNTRIES = ") + len("var GEO_COUNTRIES = "):].rstrip().rstrip(";"))
B = {it["iso"]: it for it in bundled["items"]}


def uri(q): return {"type": "uri", "value": "http://www.wikidata.org/entity/" + q}
def lit(v, lang="ru"): return {"type": "literal", "xml:lang": lang, "value": v}
def num(v): return {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#decimal", "value": str(v)}
NORMAL = {"type": "uri", "value": "http://wikiba.se/ontology#NormalRank"}
PREFERRED = {"type": "uri", "value": "http://wikiba.se/ontology#PreferredRank"}

FORMAL_EN = {"CN": "People's Republic of China", "GM": "The Gambia", "US": "United States of America", "CZ": "Czech Republic"}
FORMAL = {"CN": "Китайская Народная Республика", "US": "Соединённые Штаты Америки", "KR": "Республика Корея",
          "BY": "Белоруссия", "MD": "Молдавия", "CD": "Демократическая Республика Конго"}


def canned(mode="ok"):
    """SPARQL JSON in the shape query.wikidata.org returns, with the mess real data has."""
    rows, n = [], 1000
    for iso, it in sorted(B.items()):
        n += 1
        if mode == "few" and n > 1100:
            break
        caps = it.get("capitals") or [it["capital"]]
        caps_en = it.get("capitals_en") or [it["capital_en"]]
        if iso == "KZ":
            caps = ["Астана"]
        for i, cap in enumerate(caps):
            row = {"country": uri("Q%d" % n), "countryLabel": lit(FORMAL.get(iso, it["name"])), "iso": {"type": "literal", "value": iso},
                   "countryEn": lit(FORMAL_EN.get(iso, it["name_en"]).replace("’", "'"), "en"),
                   "capital": uri("Q%d" % (50000 + n * 10 + i)), "capitalLabel": lit(cap),
                   "capitalRank": PREFERRED if (iso == "MM" and i == 0) else NORMAL,
                   "population": num(it["population"]), "area": num("12345.6"),
                   "flag": {"type": "uri", "value": "http://commons.wikimedia.org/wiki/Special:FilePath/Flag%20of%20" + iso + ".svg"}}
            if i < len(caps_en):
                row["capitalEn"] = lit(caps_en[i].replace("’", "'"), "en")
            if iso == "BT":
                del row["countryEn"], row["capitalEn"]                       # no English labels at all
            if iso == "LS":
                row["countryEn"] = lit("Лесото", "en")                        # junk in the English label
            if mode == "junk" and iso in ("FR", "DE", "IT", "ES", "PT", "SE", "NO", "FI"):
                row["countryLabel"] = lit("Country " + iso, "en")          # no Russian label: English fallback text
            if iso == "TV":
                del row["capital"], row["capitalLabel"], row["capitalRank"]   # OPTIONAL not bound
            if iso == "PW":
                row["capitalLabel"] = {"type": "literal", "value": "Q%d" % (50000 + n * 10)}   # capital without a Russian label
            rows.append(row)
    # a second entity carrying the same ISO code, with the long formal label
    rows.append({"country": uri("Q29999"), "countryLabel": lit("Королевство Нидерландов"), "iso": {"type": "literal", "value": "NL"},
                 "capital": uri("Q727"), "capitalLabel": lit("Амстердам"), "capitalRank": NORMAL, "population": num(17900000)})
    # things that are not UN member states, and an entity without any label
    rows.append({"country": uri("Q1410"), "countryLabel": lit("Гибралтар"), "iso": {"type": "literal", "value": "GI"}, "population": num(34000)})
    rows.append({"country": uri("Q865"), "countryLabel": lit("Тайвань"), "iso": {"type": "literal", "value": "TW"}, "population": num(23000000)})
    rows.append({"country": uri("Q9"), "countryLabel": {"type": "literal", "value": "Q9"}, "iso": {"type": "literal", "value": "ZZ"}})
    return {"head": {"vars": ["country", "countryLabel", "countryEn", "iso", "capital", "capitalLabel", "capitalEn", "capitalRank", "population", "area", "flag"]},
            "results": {"bindings": rows}}


state = {"mode": "ok", "hits": []}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        state["hits"].append({"ua": self.headers.get("User-Agent"), "query": (parse_qs(body).get("query") or [""])[0]})
        out = json.dumps(canned(state["mode"])).encode()
        self.send_response(200); self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out)
    do_GET = do_POST


httpd = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
FAKE = "http://127.0.0.1:%d/sparql" % httpd.server_address[1]
tmp = tempfile.mkdtemp(prefix="geo-pack-")


def build(mode):
    state["mode"] = mode
    out = os.path.join(tmp, mode + ".json")
    if os.path.exists(out):
        os.remove(out)
    r = subprocess.run([sys.executable, SERVER, "--packs-dir", PACKS, "--data-dir", os.path.join(tmp, "data"), "--build-pack", "countries",
                        "--out", out, "--sparql-url", FAKE, "--fetch-interval", "0", "--fetch-retries", "1"],
                       capture_output=True, text=True, timeout=120)
    data = json.load(open(out, encoding="utf-8")) if os.path.exists(out) else None
    return r, data


print("== build through the hub CLI, well-formed data")
r, data = build("ok")
check(r.returncode == 0, "hub CLI builds the pack (exit 0)", r.stdout[-600:] + r.stderr[-600:])
check("validation: no problems" in r.stdout, "validate() reports no problems", r.stdout[-400:])
check(data and data.get("version") == 1 and len(data["items"]) == 193, "193 items, version 1", data and len(data["items"]))
D = {it["iso"]: it for it in (data or {}).get("items", [])}
check(state["hits"] and "tvgames" in (state["hits"][-1]["ua"] or ""), "descriptive User-Agent sent", state["hits"][-1]["ua"] if state["hits"] else "")
q = state["hits"][-1]["query"] if state["hits"] else ""
check("wdt:P297" in q and "p:P36" in q and "pq:P582" in q and 'wikibase:language "ru"' in q, "query asks for ISO code, capital statements without end date, Russian labels")
check(D["CN"]["name"] == "Китай" and D["US"]["name"] == "США" and D["BY"]["name"] == "Беларусь", "formal labels replaced by display names")
check(D["FR"]["name"] == "Франция" and D["FR"]["capital"] == "Париж" and D["FR"]["region"] == "europe", "ordinary country passes through")
check(D["NL"]["name"] == "Нидерланды" and D["NL"]["capital"] == "Амстердам" and "Гаага" in D["NL"].get("capitals", []), "two entities for NL merged to the short one; The Hague kept as non-distractor")
check(D["ZA"].get("capitalUnclear") is True and len(D["ZA"]["capitals"]) == 3, "South Africa: three capitals, no capital question")
check(D["MM"]["capital"] == "Нейпьидо" and not D["MM"].get("capitalUnclear"), "preferred-rank capital wins")
check(D["KZ"]["capital"] == "Астана" and "capitals" not in D["KZ"], "single capital: no capitals list")
check(D["TV"]["capital"] is None and D["TV"].get("capitalUnclear") is True, "no capital bound -> null and unclear")
check(D["PW"]["capital"] is None and D["PW"].get("capitalUnclear") is True, "capital without Russian label -> null and unclear")
check("GI" not in D and "TW" not in D and "ZZ" not in D, "non-members and unlabeled entities dropped")
check(D["DE"]["flag"].startswith("https://commons.wikimedia.org/") and D["DE"]["flag"].endswith("width=640"), "flag URL normalised")
check(all(set(it) >= {"iso", "name", "region", "population", "capital"} for it in data["items"]), "required fields in every item")
check(all(D[i]["region"] == B[i]["region"] for i in B), "regions equal to the bundled set")

print("== English labels (BRIEF3)")
check("rdfs:label ?countryEn" in q and "rdfs:label ?capitalEn" in q and 'LANG(?countryEn) = "en"' in q, "query asks for English labels of country and capital")
check(D["CN"]["name_en"] == "China" and D["GM"]["name_en"] == "Gambia" and D["CZ"]["name_en"] == "Czechia", "formal English labels replaced by display names")
check(D["FR"]["name_en"] == "France" and D["FR"]["capital_en"] == "Paris", "English name and capital pass through")
check(D["AG"]["capital_en"] == "St. John’s", "straight apostrophe becomes the typographic one", D["AG"].get("capital_en"))
check(D["NL"]["capital_en"] == "Amsterdam" and "The Hague" in D["NL"].get("capitals_en", []), "NL: English capitals list mirrors the Russian one")
check(D["MM"]["capital_en"] == "Naypyidaw", "preferred capital: English label of the same entity")
check("name_en" not in D["BT"] and "capital_en" not in D["BT"] and D["BT"]["name"] == "Бутан", "no English label: fields left out, Russian intact")
check("name_en" not in D["LS"], "Cyrillic in the English label is dropped")
check("capital_en" not in D["TV"] and "capital_en" not in D["PW"], "no capital -> no English capital")
check(sum(1 for it in data["items"] if "name_en" in it) >= 190, "English names for almost every country")
check(all(D[i]["name_en"] == B[i]["name_en"] for i in D if "name_en" in D[i]), "English names agree with the bundled set",
      [(i, D[i]["name_en"], B[i]["name_en"]) for i in D if D[i].get("name_en") not in (None, B[i]["name_en"])][:5])

print("== broken data")
r, data2 = build("few")
check(r.returncode == 1 and data2 is None, "too few countries: build fails, nothing written", r.stdout[-300:])
r, data3 = build("junk")
check(r.returncode == 1, "eight countries without Russian names: rejected (more than MAX_PROBLEMS)", r.stdout[-300:])
check("not Russian" in r.stdout, "problems are listed", r.stdout[-300:])

print("== validate() directly")
good = json.loads(json.dumps({"version": 1, "items": list(D.values())}))
check(pack.validate(good) == [], "clean data: no problems", pack.validate(good)[:3])
def mutated(fn):
    d = json.loads(json.dumps(good)); fn(d); return pack.validate(d)
check(len(mutated(lambda d: d["items"][0].update(name="Albania"))) == 1, "Latin name rejected")
check(len(mutated(lambda d: d["items"][1].update(population=12))) == 1, "absurd population rejected")
check(len(mutated(lambda d: d["items"][2].update(capital="Q1234"))) == 1, "QID as capital rejected")
check(len(mutated(lambda d: d["items"].append(dict(d["items"][3])))) >= 1, "duplicate rejected")
check(len(mutated(lambda d: d["items"].pop())) == 1, "missing country reported")
check(len(mutated(lambda d: d["items"][5].update(region="asia" if d["items"][5]["region"] != "asia" else "europe"))) == 1, "wrong region rejected")
check(len(mutated(lambda d: d["items"][6].update(name=d["items"][7]["name"]))) == 1, "same name twice rejected")
check(len(mutated(lambda d: d.update(version=2))) > pack.MAX_PROBLEMS, "wrong version rejects the build")
check(len(mutated(lambda d: d["items"][0].update(name_en="Албания"))) == 1, "Cyrillic name_en rejected")
check(len(mutated(lambda d: d["items"][1].update(name_en="Q42"))) == 1, "QID as name_en rejected")
check(len(mutated(lambda d: d["items"][2].update(name_en=d["items"][3]["name_en"]))) == 1, "same English name twice rejected")
check(len(mutated(lambda d: d["items"][4].update(capitals_en=["Somewhere"]))) == 1, "broken capitals_en rejected")
check(mutated(lambda d: [it.pop("name_en", None) for it in d["items"][:20]]) == [], "missing English fields are allowed")

print("== bundled fallback has the same shape and passes the same validation")
check(bundled["version"] == pack.VERSION, "same version")
bp = pack.validate(bundled)
check(bp == [], "bundled set passes validate()", bp[:5])
check(set(B) == set(pack.REGION), "bundled set = the 193 codes of the pack")
check(all(B[i]["region"] == pack.REGION[i] for i in B), "same regions")
for iso in pack.CAPITAL_UNCLEAR:
    check(B[iso].get("capitalUnclear") is True, "bundled marks %s as unclear too" % iso)
check(all(B[i]["name"] == v for i, v in pack.DISPLAY_NAME.items()), "display names agree with the bundled names",
      [(i, v, B[i]["name"]) for i, v in pack.DISPLAY_NAME.items() if B[i]["name"] != v])
check(all(pack.is_english(B[i].get("name_en")) and pack.is_english(B[i].get("capital_en"), 44) for i in B), "bundled: English name and capital for all 193")
check(len(set(B[i]["name_en"] for i in B)) == 193, "bundled: English names unique")
check(all(B[i]["name_en"] == v for i, v in pack.DISPLAY_NAME_EN.items()), "English display names agree with the bundled names",
      [(i, v, B[i]["name_en"]) for i, v in pack.DISPLAY_NAME_EN.items() if B[i]["name_en"] != v])
check(all(B[i]["capital_en"] == v for i, v in pack.PRIMARY_CAPITAL_EN.items()), "English primary capitals agree with the bundled ones",
      [(i, v, B[i]["capital_en"]) for i, v in pack.PRIMARY_CAPITAL_EN.items() if B[i]["capital_en"] != v])
check(all(B[i]["capital"] == v for i, v in pack.PRIMARY_CAPITAL.items()), "primary capitals agree with the bundled capitals",
      [(i, v, B[i]["capital"]) for i, v in pack.PRIMARY_CAPITAL.items() if B[i]["capital"] != v])

httpd.shutdown()
bad = results.count(False)
print(("FAILED: %d of %d" % (bad, len(results))) if bad else ("OK: %d checks" % len(results)))
sys.exit(1 if bad else 0)
