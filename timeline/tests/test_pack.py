#!/usr/bin/env python3
"""Pack test: packs/timeline_events.py against a local fake SPARQL endpoint (canned JSON).

    python3 tests/test_pack.py

The real Wikidata Query Service is not reachable from the development machine, so this
proves the builder, the filters and validate() — not the queries themselves."""
import http.server
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import threading
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
SERVER = os.path.join(os.path.dirname(GAME), "party", "server.py")
PORT = 8957
passed = []


def check(cond, name, extra=""):
    if not cond:
        raise AssertionError("FAIL: %s %s" % (name, extra))
    passed.append(name)
    print("  ok  " + name)


def uri(q):
    return {"type": "uri", "value": "http://www.wikidata.org/entity/" + q}


def lit(v, lang=None):
    d = {"type": "literal", "value": v}
    if lang:
        d["xml:lang"] = lang
    return d


def date(y, bc=False):
    return {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#dateTime",
            "value": "%s%04d-05-01T00:00:00Z" % ("-" if bc else "", y)}


def num(n):
    return {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#integer", "value": str(n)}


def row(q, label, y, links=80, extra=None, kind=None, label_en=None, bc=False, extra_en=None):
    r = {"item": uri(q), "date": date(y, bc), "links": num(links)}
    if label:
        r["label"] = lit(label, "ru")
    if label_en:
        r["labelEn"] = lit(label_en, "en")
    if extra:
        r["extra"] = lit(extra, "ru")
    if extra_en:
        r["extraEn"] = lit(extra_en, "en")
    if kind:
        r["kind"] = uri(kind)
    return r


def canned():
    films = [row("Q%d" % (1000 + i), "Фильм номер %s" % "абвгдежзиклмнопрстуфхцчшщэюя"[i % 27] * (1 + i // 27), 1950 + i % 60, 200 - i, "Режиссёр %d" % (i % 7))
             for i in range(150)]
    films += [
        row("Q83495", "Матрица", 1999, 142, "Лана Вачовски", label_en="The Matrix", extra_en="Lana Wachowski"),
        row("Q83495", "Матрица", 1999, 142, "Лилли Вачовски", label_en="The Matrix", extra_en="Lilly Wachowski"),
        row("Q2001", "Двухлетний фильм", 1968, 90, "А"), row("Q2001", "Двухлетний фильм", 1969, 90, "А"),       # two years
        row("Q2002", "Бегущий по лезвию 2049", 2017, 90, "Дени Вильнёв"),                                         # digits
        row("Q2003", "Q2003", 1990, 90),                                                                          # no label
        row("Q2004", "Одиссея 68", 1968, 90, "С. К."),                                                            # own year tail? (68 != 1968: kept)
        row("Q2005", "Титаник", 1997, 150, "Джеймс Кэмерон"), row("Q2006", "Титаник", 1953, 71, "Джеймс Кэмерон"),  # same text+d twice
        row("Q2007", "Фильм из будущего", 2999, 90, "Б"),
        row("Q2008", "Король Лев (мультфильм)", 1994, 130, "Роджер Аллерс"),
        row("Q2009", "Древний фильм", 44, 90, "В", bc=True),
        row("Q2010", "Only English Title", 1980, 90),                                                              # no Cyrillic anywhere but d has
        row("Q2011", "Остров", 2006, 95, label_en="The Island"), row("Q2012", "Остров сокровищ", 1990, 94, label_en="The Island"),  # one English title twice
        row("Q2013", "Бегущий по лезвию", 1982, 120, "Ридли Скотт", label_en="Blade Runner 1982 cut", extra_en="Ridley Scott"),   # digits only in English
        row("Q2014", "Амели", 2001, 110, "Жан-Пьер Жёне", label_en="Амели"),                                        # Cyrillic «English» label
        row("Q2015", "Шрек", 2001, 130, "Эндрю Адамсон", label_en="Shrek"),                                         # director without English name
    ]
    albums = [row("Q3001", None, 1982, 120, "Майкл Джексон", label_en="Thriller", extra_en="Michael Jackson"),
              row("Q3002", "Группа крови", 1988, 60, "Кино"),
              row("Q3003", None, 1975, 60, None, label_en="No Performer")]
    singles = [row("Q3101", None, 1971, 90, "Джон Леннон", label_en="Imagine", extra_en="John Lennon")]
    operas = [row("Q3201", "Кармен", 1875, 70, "Жорж Бизе", label_en="Carmen", extra_en="Georges Bizet")]
    launches = [row("Q4001", "Вояджер-1", 1977, 110, label_en="Voyager 1"), row("Q4002", "Спутник-1", 1957, 150, label_en="Sputnik 1"),
                row("Q4003", "Космос-954", 1977, 90),                       # deny word: numbered Kosmos satellites
                row("Q4004", "Метеосат-7", 1997, 45)]                       # an ordinary satellite: too few languages
    disc = [row("Q560", "гелий", 1868, 180, kind="Q11344", label_en="helium"), row("Q12138", "пенициллин", 1928, 120, label_en="penicillin"),
            row("Q339", "Плутон", 1930, 200, kind="Q2199", label_en="Pluto"), row("Q3123", "Европа", 1610, 120, kind="Q2537"),
            row("Q4100", "Паллада", 1802, 95, kind="Q3863"),                # asteroid: needs 130
            row("Q4101", "Дальний спутник", 1999, 60, kind="Q2537")]        # obscure moon: needs 80
    disc += [row("Q%d" % (7100 + i), "элемент %s" % "абвгдежзиклмнопрстуфхцчшщ"[i], 1700 + 3 * i, 100 + i, kind="Q11344")
             for i in range(25)]                                            # 25 elements: only the 20 best are kept
    battles = [row("Q5001", "Битва при Гастингсе", 1066, 90, label_en="Battle of Hastings"), row("Q5002", "Битва при Пуатье (1356)", 1356, 60),
               row("Q5003", "Марафонская битва", 490, 90, bc=True),
               row("Q5004", "Битва у деревни Малые Кочки", 1659, 47),      # local battle: 47 languages < 80
               row("Q5005", "Битва при Аустерлице", 1805, 120), row("Q5006", "Битва при Ватерлоо", 1815, 130),
               row("Q5007", "Битва при Лейпциге", 1813, 95), row("Q5008", "Битва при Геттисберге", 1863, 85),  # 4 big 19th-c. battles
               row("Q5009", "Сражение у мыса Нигде", 1890, 82),             # 5th in the century: over the cap of 3
               row("Q5010", "Битва при Ватерлоо (мир)", 1815, 10)]
    treaties = [row("Q5101", "Вестфальский мир", 1648, 80),                # not allow-listed any more
                row("Q5102", "Пакт о ненападении между кем-то", 1934, 90),  # pacts are dropped
                row("Q5103", "Ништадтский мирный договор", 1721, 70),
                row("Q5104", "Версальский мирный договор", 1919, 120)]       # allow-listed
    russia = [row("Q6001", "Отмена крепостного права", 1861, 60, label_en="Emancipation reform of 1861"), row("Q6002", "Теракт на станции", 1977, 40),
              row("Q6003", "Выборы президента", 1996, 60), row("Q6004", "Летние Олимпийские игры 1980", 1980, 150),
              row("Q6005", "Конференция в Петербурге", 1899, 70),          # conference: niche word
              row("Q6006", "Тильзитский мир", 1807, 75),                    # «мир» = treaty: niche word
              row("Q6007", "Пожар в уездном городе", 1888, 35),             # 35 languages < 50
              row("Q6008", "Основание Санкт-Петербурга", 1703, 95)]
    return [("wd:Q11424", films), ("wd:Q482994", albums), ("wd:Q134556", singles), ("wd:Q1344 ", operas),
            ("P619", launches), ("P575", disc), ("wd:Q178561", battles), ("wd:Q131569", treaties),
            ("wd:Q159 ", russia)]


CANNED = canned()
FAIL = {"marker": None}
SEEN = []


class Fake(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode()
        self.answer(urllib.parse.parse_qs(body).get("query", [""])[0])

    def do_GET(self):
        self.answer(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("query", [""])[0])

    def answer(self, query):
        SEEN.append(query)
        rows = None
        for marker, data in CANNED:
            if marker in query:
                if FAIL["marker"] == marker:
                    self.send_response(400); self.end_headers(); self.wfile.write(b"bad query"); return
                rows = data
                break
        if rows is None:
            self.send_response(400); self.end_headers(); self.wfile.write(b"unknown query"); return
        out = json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


def build(tmp, name="out.json", packs=None):
    out = os.path.join(tmp, name)
    r = subprocess.run([sys.executable, SERVER, "--packs-dir", packs or os.path.join(GAME, "packs"), "--data-dir", os.path.join(tmp, "data"),
                        "--build-pack", "timeline_events", "--out", out,
                        "--sparql-url", "http://127.0.0.1:%d/sparql" % PORT,
                        "--fetch-interval", "0", "--fetch-retries", "1", "--fetch-backoff", "0.05"],
                       capture_output=True, text=True, timeout=120)
    data = None
    if os.path.exists(out):
        with open(out, encoding="utf-8") as f:
            data = json.load(f)
    return r, data


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Fake)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    tmp = tempfile.mkdtemp(prefix="tl-pack-")
    os.makedirs(os.path.join(tmp, "data"))

    print("build against canned SPARQL")
    r, data = build(tmp)
    print("\n".join("      " + l for l in r.stdout.splitlines()[:40]))
    check(r.returncode == 0, "server.py --build-pack exits 0", r.stdout + r.stderr)
    check("validation: no problems" in r.stdout, "validate() reports no problems")
    check(len(SEEN) == 9, "9 queries were sent (%d): the sport queries are gone" % len(SEEN))
    check(not any("Q159821" in q or "Q19317" in q or "Q82414" in q for q in SEEN), "no Olympics / World Cup queries")
    check(all("wikibase:BestRank" in q and "timePrecision" in q for q in SEEN), "every query asks for best rank and date precision")
    check(data["version"] == 2 and [c["id"] for c in data["categories"]] == ["russia", "world", "science", "cinema", "music", "space", "reality"], "version 2 + fixed categories (sport replaced by reality)")
    check(not any(it["c"] in ("sport", "reality") for it in data["items"]), "the pack adds nothing to «Русские реалити» and has no sport")
    by = dict((it["id"], it) for it in data["items"])
    check(len(by) == len(data["items"]), "ids are unique")
    check(set(by["Q83495"].keys()) == {"id", "t", "d", "y", "c", "n", "t_en", "d_en"}, "item shape is {id,t,d,y,c,n} + English twins t_en, d_en")
    check(set(by["Q5001"].keys()) == {"id", "t", "d", "y", "c", "n", "t_en", "d_en"} and set(by["Q2003" if "Q2003" in by else "Q2004"].keys()) <= {"id", "t", "d", "y", "c", "n"}, "items without an English label have no English twin")
    print("English twins (BRIEF3)")
    check(all("?labelEn" in q.split("WHERE")[0] and 'LANG(?labelEn) = "en"' in q for q in SEEN), "every query selects an optional English label")
    check(by["Q83495"]["t_en"] == "“The Matrix”" and by["Q83495"]["d_en"] == "film · dir. Lana Wachowski, Lilly Wachowski", "film: English title and directors", by["Q83495"])
    check(by["Q3001"].get("t_en") == "“Thriller”" and by["Q3001"].get("d_en") == "album · Michael Jackson", "album in English")
    check(by["Q3101"].get("d_en") == "song · John Lennon" and by["Q3201"].get("t_en") == "Premiere of the opera “Carmen”" and by["Q3201"].get("d_en") == "composer: Georges Bizet", "single and opera in English")
    check(by["Q4001"].get("t_en") == "Launch of “Voyager 1”" and by["Q4001"].get("d_en") == "spacecraft", "launch in English")
    check(by["Q560"].get("t_en") == "Helium" and by["Q560"].get("d_en") == "chemical element — when was it found?", "discovery in English, capitalised")
    check(by["Q339"].get("d_en", "").startswith("dwarf planet"), "dwarf planet in English")
    check(by["Q5001"].get("t_en") == "Battle of Hastings" and by["Q5001"].get("d_en") == "battle", "battle in English")
    check("t_en" not in by["Q6001"], "events in Russia stay Russian-only")
    check("Q2011" in by and "Q2012" in by and "t_en" not in by["Q2011"] and "t_en" not in by["Q2012"], "one English title twice: both lose the English twin, keep the Russian card")
    check("t_en" not in by["Q2013"] and "t_en" not in by["Q2014"], "English text with digits or Cyrillic is dropped")
    check(by["Q2015"].get("t_en") == "“Shrek”" and by["Q2015"].get("d_en") == "film", "a film whose director has no English name: English card without the director")
    check(sum(1 for it in data["items"] if "t_en" in it) >= 10, "English twins come through")
    m = by["Q83495"]
    check(m["t"] == "«Матрица»" and m["y"] == 1999 and m["c"] == "cinema" and m["d"] == "фильм · реж. Лана Вачовски, Лилли Вачовски", "two rows of one film are merged: %s" % m)
    check("Q2001" not in by, "item with two different years is dropped")
    check("Q2002" not in by, "label with a 4-digit number is dropped")
    check("Q2003" not in by, "label equal to the QID (no label) is dropped")
    check("Q2005" not in by and "Q2006" not in by, "two cards with the same text are both dropped")
    check("Q2007" not in by, "future year is dropped")
    check(by["Q2008"]["t"] == "«Король Лев»", "trailing parenthetical is stripped")
    check("Q2009" not in by and "Q5003" not in by, "BC dates are not emitted by the pack")
    check(by["Q3001"]["t"] == "«Thriller»" and by["Q3001"]["d"] == "альбом · Майкл Джексон", "album with an English title and a Russian performer is kept")
    check("Q3003" not in by, "album without a performer is dropped")
    check(by["Q3101"]["d"] == "песня · Джон Леннон" and by["Q3201"]["t"] == "Премьера оперы «Кармен»", "single and opera cards")
    check(by["Q4001"]["t"] == "Запуск «Вояджер-1»" and by["Q4001"]["c"] == "space", "launch card")
    check("Q4003" not in by, "strict space: deny word (numbered «Космос-…» satellites) drops the card")
    check("Q4004" not in by, "strict space: a satellite with 45 language versions is dropped (needs 75)")
    check(by["Q3123"]["c"] == "space" and by["Q339"]["c"] == "space", "planets and moons go to the «Космос» hall")
    check("Q4100" not in by and "Q4101" not in by, "strict space: an asteroid below 130 and an obscure moon below 80 are dropped")
    els = [it for it in data["items"] if it["id"].startswith("Q71") or it["id"] == "Q560"]
    check(len(els) == 20 and min(it["n"] for it in els) == 106, "science: only the 20 best-known chemical elements are kept (%d)" % len(els))
    check(by["Q560"]["t"] == "Гелий" and "химический элемент" in by["Q560"]["d"], "discovery card capitalised, kind from P31")
    check(by["Q339"]["d"].startswith("карликовая планета"), "dwarf planet kind")
    check("Q5001" in by and "Q5002" not in by, "battle kept, battle with a year in brackets dropped")
    check("Q5004" not in by, "strict world: a local battle with 47 language versions is dropped (needs 80)")
    check(all(q in by for q in ("Q5005", "Q5006", "Q5007")) and "Q5008" not in by and "Q5009" not in by,
          "strict world: at most 3 battles per century, the most notable ones (Аустерлиц, Ватерлоо, Лейпциг)")
    check("Q5104" in by and "Q5101" not in by, "only the allow-listed Versailles treaty is kept; Westphalia is dropped")
    check("Q5102" not in by and "Q5103" not in by, "every other treaty / pact is dropped, however notable")
    check("Q6001" in by and "Q6002" not in by and "Q6003" not in by and "Q6004" not in by, "Russia: tragedy / election / year-in-label dropped")
    check("Q6005" not in by and "Q6006" not in by, "strict Russia: conferences and treaties («… мир») are dropped")
    check("Q6007" not in by and "Q6008" in by, "strict Russia: 35 language versions is too few, 95 is fine")
    bad = [it for it in data["items"] if str(it["y"]) in it["t"] + it.get("d", "")]
    check(not bad, "no card text contains its own year")
    cin = [it for it in data["items"] if it["c"] == "cinema"]
    check(cin == sorted(cin, key=lambda it: (-it["n"], it["id"])), "inside a category cards are ordered by sitelinks")

    print("one failing category")
    FAIL["marker"] = "P619"
    with open(os.path.join(tmp, "data", "timeline_events.json"), "w", encoding="utf-8") as f:
        json.dump(data, f)
    r2, data2 = build(tmp, "out2.json")
    check(r2.returncode == 0, "a failing query does not fail the build", r2.stdout)
    check("space: reused 2 cards from the previous build" in r2.stdout, "the failed category is taken from the previous good build")
    check(sorted(it["id"] for it in data2["items"]) == sorted(by), "result equals the previous build")
    FAIL["marker"] = None

    print("validate() rejects junk")
    spec = importlib.util.spec_from_file_location("timeline_events", os.path.join(GAME, "packs", "timeline_events.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    check(mod.validate(data) == [], "good data: no problems")
    def probs(change):
        d = json.loads(json.dumps(data))
        change(d)
        return mod.validate(d)
    check(probs(lambda d: d.update(version=1)) == ["wrong version"], "an old version-1 build is rejected")
    check(any("too few" in p for p in probs(lambda d: d.update(items=d["items"][:10]))), "too few items")
    check(any("duplicate id" in p for p in probs(lambda d: d["items"].append(dict(d["items"][0])))), "duplicate id")
    check(any("no label" in p for p in probs(lambda d: d["items"][0].update(t="Q123"))), "label is a QID")
    check(any("absurd year" in p for p in probs(lambda d: d["items"][0].update(y=3000))), "year in the future")
    check(any("absurd year" in p for p in probs(lambda d: d["items"][0].update(y="1999"))), "year is not a number")
    check(any("unknown category" in p for p in probs(lambda d: d["items"][0].update(c="politics"))), "unknown category")
    check(any("gives the year away" in p for p in probs(lambda d: d["items"][0].update(t="Событие 1999 года"))), "text with a year")
    check(any("gives the year away" in p for p in probs(lambda d: d["items"][0].update(t="Only latin", d=None))), "no Russian text at all")
    check(any("duplicate text" in p for p in probs(lambda d: d["items"][1].update(t=d["items"][0]["t"], d=d["items"][0].get("d")))), "duplicate text")
    check(any("categories differ" in p for p in probs(lambda d: d["categories"].pop())), "changed category list")
    check(any("English text" in p for p in probs(lambda d: d["items"][0].update(t_en="Event of 1999"))), "English text with a year")
    check(any("English text" in p for p in probs(lambda d: d["items"][0].update(t_en="Событие"))), "Cyrillic English text")
    def two_en(d):
        e = [it for it in d["items"] if "t_en" in it]
        e[1]["t_en"], e[1]["d_en"] = e[0]["t_en"], e[0].get("d_en")
    check(any("duplicate English text" in p for p in probs(two_en)), "duplicate English text")

    print("bundled starter set has the same shape and obeys the same rules")
    node = subprocess.run(["node", "-e", "var window=globalThis, fs=require('fs');"
                           "eval(fs.readFileSync(process.argv[1],'utf8')+';'+fs.readFileSync(process.argv[2],'utf8')+';process.stdout.write(JSON.stringify(TIMELINE_BUNDLED))');",
                           os.path.join(GAME, "src", "reality-data.js"), os.path.join(GAME, "src", "data.js")], capture_output=True, text=True)
    b = json.loads(node.stdout)
    check(b["version"] == mod.VERSION == 2 and b["categories"] == mod.CATEGORIES, "bundled: same version (2) and the same categories as the pack")
    check(all(set(it.keys()) <= {"id", "t", "d", "y", "c"} and {"id", "t", "y", "c"} <= set(it.keys()) for it in b["items"]), "bundled: item keys are a subset of the pack's")
    check(all(mod._acceptable(it["t"], it.get("d"), abs(it["y"])) for it in b["items"]), "bundled: every card passes the pack's text rules")
    check(len(set(it["id"] for it in b["items"])) == len(b["items"]) and len(set(it["t"] for it in b["items"])) == len(b["items"]), "bundled: unique ids and texts")
    per = {}
    for it in b["items"]:
        per.setdefault(it["c"], set()).add(it["y"])
    check(all(len(v) >= 50 for k, v in per.items() if k != "reality"), "bundled: at least 50 distinct years in every history hall %s" % dict((k, len(v)) for k, v in per.items()))
    check(len(per.get("reality", ())) >= 12, "bundled: «Русские реалити» spans at least 12 years (%d)" % len(per.get("reality", ())))
    check(all(isinstance(it["y"], int) and -800 <= it["y"] <= 2026 and it["y"] != 0 for it in b["items"]), "bundled: years are sane")
    cnt = dict((k, sum(1 for it in b["items"] if it["c"] == k)) for k in per)
    check(cnt["world"] >= 120 and len(per["world"]) == cnt["world"], "bundled: ≥ 120 world events, all of different years (%d)" % cnt["world"])
    check(cnt["space"] >= 70 and len(per["space"]) >= 70, "bundled: ≥ 70 space events over ≥ 70 years (%d events, %d years)" % (cnt["space"], len(per["space"])))
    check(not any(it["c"] == "sport" for it in b["items"]), "bundled: no sport hall any more")
    niche = [it["t"] for it in b["items"] if it["c"] in ("world", "russia") and mod._NICHE.search(it["t"]) and "Версальский" not in it["t"] and "независимости США" not in it["t"]]
    check(not niche, "bundled history halls contain no pact / treaty / conference cards except Versailles and the US Declaration of Independence", niche)

    print("English bundled starter set (data-en.js) obeys the English text rules")
    node = subprocess.run(["node", "-e", "var window=globalThis, fs=require('fs');"
                           "eval(fs.readFileSync(process.argv[1],'utf8')+';process.stdout.write(JSON.stringify([TIMELINE_BUNDLED_EN, TIMELINE_NEWYEAR_EN]))');",
                           os.path.join(GAME, "src", "data-en.js")], capture_output=True, text=True)
    be, nye = json.loads(node.stdout)
    check(be["version"] == 2 and [c["id"] for c in be["categories"]] == ["britain", "world", "science", "cinema", "music", "space", "tvshows"], "English: version 2, Russia-specific halls replaced by britain / tvshows")
    check(all(set(it.keys()) <= {"id", "t", "d", "y", "c"} for it in be["items"]), "English: item keys are a subset of the pack's")
    bad_en = [it["t"] for it in be["items"] + nye["items"] if not mod._acceptable_en(it["t"], it.get("d"), abs(it["y"]))]
    check(not bad_en, "English: every card passes the English text rules (no year, Latin, no Cyrillic)", bad_en[:5])
    check(len(set(it["id"] for it in be["items"])) == len(be["items"]) and len(set(it["t"] for it in be["items"])) == len(be["items"]), "English: unique ids and texts")
    pe = {}
    for it in be["items"]:
        pe.setdefault(it["c"], []).append(it["y"])
    check(all(len(set(pe[k])) == len(pe[k]) for k in ("britain", "world", "science", "cinema", "music")), "English history halls: every event of a different year")
    check(all(len(set(v)) >= 50 for k, v in pe.items() if k != "tvshows") and len(set(pe["tvshows"])) >= 12, "English: ≥ 50 distinct years per hall, Reality TV ≥ 12", dict((k, len(set(v))) for k, v in pe.items()))
    ny_by = dict((it["id"], it) for it in nye["items"])
    check(len(nye["decks"]) == 10 and all(len(dk["ids"]) == 11 and len(set(ny_by[i]["y"] for i in dk["ids"])) == 11 for dk in nye["decks"]), "English festive: 10 decks of 11 cards, distinct years in each")

    print("timeline_curation.json: the owner's allow / deny lists and thresholds")
    cur = mod.load_curation()
    check(cur["rules"]["world/battle"]["min_links"] >= 80 and "Версальский мирный договор" in cur["allow"], "the shipped curation file is read and holds the strict defaults")
    alt = os.path.join(tmp, "alt-packs")
    os.makedirs(alt)
    import shutil
    shutil.copy(os.path.join(GAME, "packs", "timeline_events.py"), alt)
    with open(os.path.join(alt, "timeline_curation.json"), "w", encoding="utf-8") as f:
        json.dump({"allow": ["Битва у деревни Малые Кочки", "Q5103"], "deny": ["Q5001", "Битва при Ватерлоо"],
                   "deny_words": ["вояджер"], "rules": {"world/battle": {"per_century": 1}}}, f, ensure_ascii=False)
    r3, data3 = build(tmp, "out3.json", packs=alt)
    by3 = dict((it["id"], it) for it in data3["items"]) if data3 else {}
    check(r3.returncode == 0 and "curation: timeline_curation.json" in r3.stdout, "a custom curation file is picked up", r3.stdout[-600:])
    check("Q5004" in by3 and "Q5103" in by3, "allow by Russian label and by Q-id rescues a card below the thresholds / a treaty")
    check("Q5001" not in by3 and "Q5006" not in by3 and "Q4001" not in by3, "deny by Q-id, by label and by word")
    check("Q5005" in by3 and "Q5007" not in by3, "rule override: one battle per century")
    check("Q5101" not in by3, "the file's allow list replaces the default one")
    with open(os.path.join(alt, "timeline_curation.json"), "w", encoding="utf-8") as f:
        f.write("{ broken json")
    r4, data4 = build(tmp, "out4.json", packs=alt)
    check(r4.returncode == 0 and "ignored" in r4.stdout and sorted(it["id"] for it in data4["items"]) == sorted(by),
          "a broken curation file is logged and ignored: the defaults apply")

    srv.shutdown()
    print("\nALL PASSED: %d checks" % len(passed))


if __name__ == "__main__":
    main()
