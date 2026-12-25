#!/usr/bin/env python3
"""Pack `hat_words` against canned SPARQL rows (the real Wikidata service is not reachable from here)."""
import importlib.util, json, subprocess, sys, tempfile, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("hat_words", ROOT / "packs" / "hat_words.py")
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)

FILMS = ["Бриллиантовая рука", "Иван Васильевич меняет профессию", "Москва слезам не верит", "Операция «Ы» и другие приключения Шурика",
         "Кавказская пленница, или Новые приключения Шурика", "Служебный роман", "Белое солнце пустыни", "Джентльмены удачи"]
COUNTRIES = ["Россия", "Франция", "Япония", "Бразилия", "Египет", "Канада", "Индия", "Австралия"]


class Ctx:
    name = "hat_words"
    previous = None

    def __init__(self, junk=True, short=False):
        self.junk, self.short, self.logs, self.queries = junk, short, [], []

    def log(self, m):
        self.logs.append(m)

    def sparql(self, q):
        self.queries.append(q)
        if 'LANG(?label) = "en"' in q:
            if "Q3624078" in q:
                base, n = ["France", "Japan", "Brazil", "Egypt", "Canada", "India"], 160
            elif "Q202866" in q:
                base, n = ["The Lion King", "Toy Story", "Frozen", "Shrek"], 50
            else:
                base, n = ["Up (2009 film)", "Titanic", "Star Wars", "Jurassic Park", "Home Alone"], 70
            if self.short:
                n = 5
            rows = [{"item": "Q%d" % (i + 1), "label": (base[i] if i < len(base) else "Title %s" % en_words(i)), "links": 300 - i} for i in range(n)]
            if self.junk:
                rows += [{"item": "Q910", "label": "Ну, погоди!", "links": 400}, {"item": "Q911", "label": "Kill Bill", "links": 400},
                         {"item": "Q912", "label": "Q912", "links": 400}, {"item": "Q913", "label": "2001", "links": 400}]
            return rows
        if "Q3624078" in q:
            base, n = COUNTRIES, 160
        elif "Q202866" in q:
            base, n = ["Ну, погоди!", "Ёжик в тумане", "Чебурашка", "Маша и Медведь"], 50
        else:
            base, n = FILMS, 70
        if self.short:
            n = 5
        rows = [{"item": "Q%d" % (i + 1), "label": (base[i] if i < len(base) else "Имя %s" % words(i)), "links": 200 - i} for i in range(n)]
        if self.junk:
            rows += [
                {"item": "Q900", "label": "Q900", "links": 300},                       # no Russian label
                {"item": "Q901", "label": "Solaris", "links": 300},                    # Latin
                {"item": "Q902", "label": base[0], "links": 1},                        # duplicate
                {"item": "Q903", "label": "Убийство на улице Данте", "links": 300},    # blocked stem
                {"item": "Q904", "label": "Вий (фильм, 1967)", "links": 300},          # disambiguation suffix is cut
                {"item": "Q905", "label": "Очень-очень длинное название фильма, которое не поместится на карточке", "links": 300},
                {"item": "Q906", "label": "1984", "links": 300},                       # digits only
                {"item": "Q907", "links": 300},                                        # unbound label
            ]
        return rows


ONES = ["ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"]


EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]


def en_words(i):
    return " ".join(EN_ONES[int(c)] for c in str(i))


def words(i):
    return " ".join(ONES[int(c)] for c in str(i))


n = 0


def check(cond, name):
    global n
    assert cond, "FAIL: " + name
    n += 1
    print("  ok  " + name)


ctx = Ctx()
data = pack.build(ctx)
check(len(ctx.queries) == 6, "six SPARQL queries (three Russian, three English)")
check(data["version"] == 1 and [s["id"] for s in data["sets"]] == ["films", "cartoons", "countries"], "shape: version 1, three sets")
check([s["id"] for s in data["sets_en"]] == ["films", "cartoons", "countries"], "English sets in the same pack (sets_en)")
en_films = data["sets_en"][0]["words"]
check(en_films[0] == "Up" and "Titanic" in en_films, "English: disambiguation cut, ordered by sitelinks")
check(not any(w in en_films for w in ["Ну, погоди!", "Kill Bill", "Q912", "2001"]), "English: Cyrillic, blocked, Q-id and digit rows dropped")
check(data["sets_en"][0]["title"] == "Films" and len(data["sets_en"][2]["words"]) >= 150, "English titles and enough countries")
films = data["sets"][0]["words"]
check("Вий" in films, "disambiguation suffix removed")
check(films[0] == "Вий" and films[1] == "Бриллиантовая рука", "ordered by sitelinks")
check(not any(w in films for w in ["Solaris", "Q900", "1984", "Убийство на улице Данте"]), "junk rows dropped")
check(films.count("Бриллиантовая рука") == 1, "duplicates dropped")
check(all(len(w) <= 30 for w in films), "long titles dropped")
check(pack.validate(data) == [], "validate() accepts the clean build %s" % pack.validate(data)[:3])
json.dumps(data)

bad = json.loads(json.dumps(data))
bad["sets"][0]["words"] += ["Solaris", "Вий", ""]
p = pack.validate(bad)
check(len(p) == 3, "validate() reports junk, duplicate and empty words (%s)" % p)
check(pack.validate(pack.build(Ctx(short=True))) != [], "validate() rejects a build that came back nearly empty")
check(pack.validate({"version": 2, "sets": []}) != [], "validate() rejects a wrong version")
bad = json.loads(json.dumps(data)); bad["sets_en"][1]["words"].append("Ёжик в тумане")
check(any(x.startswith("en: ") for x in pack.validate(bad)), "validate() rejects a Russian title among the English ones")
bad = json.loads(json.dumps(data)); del bad["sets_en"]
check(pack.validate(bad) != [], "validate() requires sets_en")

# the same through the hub's own CLI, with a fake SPARQL endpoint, if the hub is next door
server = ROOT.parent / "party" / "server.py"
if server.exists():
    import http.server, threading, urllib.parse

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.reply(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("query", [""])[0])

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
            self.reply(urllib.parse.parse_qs(body).get("query", [body])[0])

        def reply(self, q):
            rows = Ctx(junk=False).sparql(q)
            out = {"head": {"vars": ["item", "label", "links"]}, "results": {"bindings": [
                {"item": {"type": "uri", "value": "http://www.wikidata.org/entity/" + r["item"]},
                 "label": {"type": "literal", "xml:lang": "ru", "value": r["label"]},
                 "links": {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#integer", "value": str(r["links"])}} for r in rows]}}
            raw = json.dumps(out).encode()
            self.send_response(200); self.send_header("Content-Type", "application/sparql-results+json")
            self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

        def log_message(self, *a):
            pass

    srv = http.server.HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = os.path.join(tempfile.mkdtemp(), "hat_words.json")
    r = subprocess.run([sys.executable, str(server), "--packs-dir", str(ROOT / "packs"), "--data-dir", tempfile.mkdtemp(),
                        "--build-pack", "hat_words", "--out", out, "--sparql-url", "http://127.0.0.1:%d/sparql" % srv.server_port,
                        "--fetch-interval", "0"], capture_output=True, text=True, timeout=120)
    print(r.stdout.strip()[-600:]); print(r.stderr.strip()[-400:])
    check(r.returncode == 0, "hub CLI --build-pack hat_words succeeds against a fake endpoint")
    built = json.load(open(out, encoding="utf-8"))
    check(built["version"] == 1 and len(built["sets"]) == 3 and len(built["sets"][2]["words"]) >= 150, "hub CLI output has the pack shape")
    check(len(built.get("sets_en", [])) == 3, "hub CLI output carries the English sets")
    srv.shutdown()
print("%d checks passed" % n)
