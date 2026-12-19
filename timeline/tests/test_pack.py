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
PORT = 8812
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


def row(q, label, y, links=80, extra=None, kind=None, label_en=None, bc=False):
    r = {"item": uri(q), "date": date(y, bc), "links": num(links)}
    if label:
        r["label"] = lit(label, "ru")
    if label_en:
        r["labelEn"] = lit(label_en, "en")
    if extra:
        r["extra"] = lit(extra, "ru")
    if kind:
        r["kind"] = uri(kind)
    return r


def canned():
    films = [row("Q%d" % (1000 + i), "Фильм номер %s" % "абвгдежзиклмнопрстуфхцчшщэюя"[i % 27] * (1 + i // 27), 1950 + i % 60, 200 - i, "Режиссёр %d" % (i % 7))
             for i in range(150)]
    films += [
        row("Q83495", "Матрица", 1999, 142, "Лана Вачовски"), row("Q83495", "Матрица", 1999, 142, "Лилли Вачовски"),
        row("Q2001", "Двухлетний фильм", 1968, 90, "А"), row("Q2001", "Двухлетний фильм", 1969, 90, "А"),       # two years
        row("Q2002", "Бегущий по лезвию 2049", 2017, 90, "Дени Вильнёв"),                                         # digits
        row("Q2003", "Q2003", 1990, 90),                                                                          # no label
        row("Q2004", "Одиссея 68", 1968, 90, "С. К."),                                                            # own year tail? (68 != 1968: kept)
        row("Q2005", "Титаник", 1997, 150, "Джеймс Кэмерон"), row("Q2006", "Титаник", 1953, 71, "Джеймс Кэмерон"),  # same text+d twice
        row("Q2007", "Фильм из будущего", 2999, 90, "Б"),
        row("Q2008", "Король Лев (мультфильм)", 1994, 130, "Роджер Аллерс"),
        row("Q2009", "Древний фильм", 44, 90, "В", bc=True),
        row("Q2010", "Only English Title", 1980, 90),                                                              # no Cyrillic anywhere but d has
    ]
    albums = [row("Q3001", None, 1982, 120, "Майкл Джексон", label_en="Thriller"),
              row("Q3002", "Группа крови", 1988, 60, "Кино"),
              row("Q3003", None, 1975, 60, None, label_en="No Performer")]
    singles = [row("Q3101", None, 1971, 90, "Джон Леннон", label_en="Imagine")]
    operas = [row("Q3201", "Кармен", 1875, 70, "Жорж Бизе")]
    launches = [row("Q4001", "Вояджер-1", 1977, 110), row("Q4002", "Спутник-1", 1957, 150)]
    disc = [row("Q560", "гелий", 1868, 180, kind="Q11344"), row("Q12138", "пенициллин", 1928, 120),
            row("Q339", "Плутон", 1930, 200, kind="Q2199")]
    battles = [row("Q5001", "Битва при Гастингсе", 1066, 90), row("Q5002", "Битва при Пуатье (1356)", 1356, 60),
               row("Q5003", "Марафонская битва", 490, 90, bc=True)]
    treaties = [row("Q5101", "Вестфальский мир", 1648, 80)]
    russia = [row("Q6001", "Отмена крепостного права", 1861, 40), row("Q6002", "Теракт на станции", 1977, 40),
              row("Q6003", "Выборы президента", 1996, 60), row("Q6004", "Летние Олимпийские игры 1980", 1980, 150)]
    oly_s = [row("Q8450", "Летние Олимпийские игры 1980", 1980, 160, "Москва"),
             row("Q8577", "Летние Олимпийские игры 2012", 2012, 190, "Лондон"),
             row("Q8403", "Летние Олимпийские игры 1948", 1948, 120, "Лондон")]
    oly_w = [row("Q9609", "Зимние Олимпийские игры 2014", 2014, 150, "Сочи")]
    wc = [row("Q7001", "Чемпионат мира по футболу 2018", 2018, 180, "Россия"),
          row("Q7002", "Чемпионат мира по футболу 2002", 2002, 150, "Япония"),
          row("Q7002", "Чемпионат мира по футболу 2002", 2002, 150, "Республика Корея")]
    return [("wd:Q11424", films), ("wd:Q482994", albums), ("wd:Q134556", singles), ("wd:Q1344 ", operas),
            ("P619", launches), ("P575", disc), ("wd:Q178561", battles), ("wd:Q131569", treaties),
            ("wd:Q159 ", russia), ("wd:Q159821", oly_s), ("wd:Q82414", oly_w), ("wd:Q19317", wc)]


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


def build(tmp, name="out.json"):
    out = os.path.join(tmp, name)
    r = subprocess.run([sys.executable, SERVER, "--packs-dir", os.path.join(GAME, "packs"), "--data-dir", os.path.join(tmp, "data"),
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
    check(len(SEEN) == 12, "12 queries were sent (%d)" % len(SEEN))
    check(all("wikibase:BestRank" in q and "timePrecision" in q for q in SEEN), "every query asks for best rank and date precision")
    check(data["version"] == 1 and [c["id"] for c in data["categories"]] == ["russia", "world", "science", "cinema", "music", "space", "sport"], "version 1 + fixed categories")
    by = dict((it["id"], it) for it in data["items"])
    check(len(by) == len(data["items"]), "ids are unique")
    check(set(by["Q83495"].keys()) == {"id", "t", "d", "y", "c", "n"}, "item shape is {id,t,d,y,c,n}")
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
    check(by["Q4001"]["t"] == "Запуск: Вояджер-1" and by["Q4001"]["c"] == "space", "launch card")
    check(by["Q560"]["t"] == "Гелий" and "химический элемент" in by["Q560"]["d"], "discovery card capitalised, kind from P31")
    check(by["Q339"]["d"].startswith("карликовая планета"), "dwarf planet kind")
    check("Q5001" in by and "Q5002" not in by, "battle kept, battle with a year in brackets dropped")
    check("Q6001" in by and "Q6002" not in by and "Q6003" not in by and "Q6004" not in by, "Russia: tragedy / election / year-in-label dropped")
    check(by["Q8450"]["t"] == "Летние Олимпийские игры" and by["Q8450"]["d"] == "город — Москва" and by["Q8450"]["y"] == 1980, "Olympics card is built from the host city")
    check("Q8577" not in by and "Q8403" not in by, "a city that hosted twice is ambiguous: both dropped")
    check(by["Q9609"]["d"] == "город — Сочи", "winter Olympics")
    check(by["Q7001"]["d"] == "страна-хозяйка — Россия" and "Q7002" not in by, "World Cup: single host kept, two hosts dropped")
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
    check("reused 2 cards from the previous build" in r2.stdout, "the failed category is taken from the previous good build")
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
    check(probs(lambda d: d.update(version=2)) == ["wrong version"], "wrong version")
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

    print("bundled starter set has the same shape and obeys the same rules")
    node = subprocess.run(["node", "-e", "eval(require('fs').readFileSync(process.argv[1],'utf8')+';process.stdout.write(JSON.stringify(TIMELINE_BUNDLED))');",
                           os.path.join(GAME, "src", "data.js")], capture_output=True, text=True)
    b = json.loads(node.stdout)
    check(b["version"] == 1 and b["categories"] == mod.CATEGORIES, "bundled: same version and the same categories as the pack")
    check(all(set(it.keys()) <= {"id", "t", "d", "y", "c"} and {"id", "t", "y", "c"} <= set(it.keys()) for it in b["items"]), "bundled: item keys are a subset of the pack's")
    check(all(mod._acceptable(it["t"], it.get("d"), abs(it["y"])) for it in b["items"]), "bundled: every card passes the pack's text rules")
    check(len(set(it["id"] for it in b["items"])) == len(b["items"]) and len(set(it["t"] for it in b["items"])) == len(b["items"]), "bundled: unique ids and texts")
    per = {}
    for it in b["items"]:
        per.setdefault(it["c"], set()).add(it["y"])
    check(all(len(v) >= 50 for v in per.values()), "bundled: at least 50 distinct years in every category %s" % dict((k, len(v)) for k, v in per.items()))
    check(all(isinstance(it["y"], int) and -800 <= it["y"] <= 2025 and it["y"] != 0 for it in b["items"]), "bundled: years are sane")

    srv.shutdown()
    print("\nALL PASSED: %d checks" % len(passed))


if __name__ == "__main__":
    main()
