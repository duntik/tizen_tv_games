# -*- coding: utf-8 -*-
"""Local stand-ins for the Wikidata Query Service AND the Commons API, for the picture pack `quiz_images`.
Both are blocked on the development machine. Canned rows include deliberately bad cases: a non-free file,
a CC BY file without an author, an NC licence, a file with Restrictions, a too small picture, a label caught by
the family filter, a painting with two painters, two items with the same label, a human among the animals."""
import json, threading, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

E = "http://www.wikidata.org/entity/"
XI = "http://www.w3.org/2001/XMLSchema#integer"
FP = "http://commons.wikimedia.org/wiki/Special:FilePath/"


def ent(q): return {"type": "uri", "value": E + q}
def lit(s): return {"type": "literal", "xml:lang": "ru", "value": s}
def num(n): return {"type": "literal", "datatype": XI, "value": str(n)}
def img(f): return {"type": "uri", "value": FP + urllib.parse.quote(f.replace(" ", "_"))}


REAL_EN = {"Q243": "Eiffel Tower", "Q142": "France", "Q151047": "The Birth of Venus", "Q99003": "Deer tick"}


def en_of(qid, ru):
    """English label for the fake: a couple of real ones, else a transliteration; ids ending in 3 (but Q243) have none."""
    from fake_wikidata import en_label
    if qid in REAL_EN:
        return REAL_EN[qid]
    if qid.endswith("3"):
        return None
    return en_label(qid + "x", ru)


def rows(data, value=False):
    out = []
    for r in data:
        b = {"item": ent(r[0]), "itemLabel": lit(r[1]), "img": img(r[2]), "sl": num(r[3])}
        e = en_of(r[0], r[1])
        if e: b["itemLabelEn"] = {"type": "literal", "xml:lang": "en", "value": e}
        if value:
            b["value"] = ent(r[4]); b["valueLabel"] = lit(r[5])
            ev = en_of(r[4], r[5])
            if ev: b["valueLabelEn"] = {"type": "literal", "xml:lang": "en", "value": ev}
            if len(r) > 6: b["group"] = ent(r[6])
        out.append(b)
    return out


LANDMARKS = [  # item, label, file, sitelinks, country, country label, class
    ("Q243", "Эйфелева башня", "Tour Eiffel.jpg", 200, "Q142", "Франция", "Q12518"),
    ("Q10285", "Колизей", "Colosseo 2020.jpg", 190, "Q38", "Италия", "Q570116"),
    ("Q9141", "Тадж-Махал", "Taj Mahal.jpg", 180, "Q668", "Индия", "Q570116"),
    ("Q83125", "Биг-Бен", "Big Ben 2012.jpg", 150, "Q145", "Великобритания", "Q12518"),
    ("Q9188", "Статуя Свободы", "Statue of Liberty 7.jpg", 170, "Q30", "США", "Q179700"),
    ("Q44440", "Мост Золотые Ворота", "GoldenGateBridge.jpg", 120, "Q30", "США", "Q12280"),
    ("Q12506", "Бурдж-Халифа", "Burj Khalifa.jpg", 140, "Q878", "ОАЭ", "Q11303"),
    ("Q131013", "Пизанская башня", "Leaning Tower of Pisa.jpg", 130, "Q38", "Италия", "Q12518"),
    ("Q83063", "Тауэрский мост", "Tower Bridge London.jpg", 110, "Q145", "Великобритания", "Q12280"),
    ("Q48435", "Саграда Фамилия", "Sagrada Familia.jpg", 125, "Q29", "Испания", "Q2977"),
    ("Q4948", "Нотр-Дам-де-Пари", "Notre Dame.jpg", 160, "Q142", "Франция", "Q2977"),
    ("Q11730", "Нойшванштайн", "Neuschwanstein Castle.jpg", 100, "Q183", "Германия", "Q23413"),
    ("Q131444", "Кремль (тестовый, несвободное фото)", "NonFree logo.jpg", 90, "Q159", "Россия", "Q570116"),
    ("Q99001", "Башня без автора", "No author tower.jpg", 85, "Q183", "Германия", "Q12518"),
    ("Q99002", "Мост с ограничением", "Restricted bridge.jpg", 80, "Q142", "Франция", "Q12280"),
]
ANIMALS = [
    ("Q140", "Лев", "Lion waiting.jpg", 300), ("Q7378", "Слон", "Elephant.jpg", 280), ("Q15083", "Жираф", "Giraffe.jpg", 250),
    ("Q35694", "Тигр", "Tiger.jpg", 290), ("Q33609", "Белый медведь", "Polar bear.jpg", 200), ("Q36557", "Гепард", "Cheetah.jpg", 190),
    ("Q42196", "Зебра", "Zebra.jpg", 180), ("Q3736439", "Кенгуру", "Kangaroo.jpg", 170),
    ("Q15978631", "Человек разумный", "Humans.jpg", 400),     # must be excluded by the query; canned row checks the builder too
    ("Q99003", "Клещ таёжный", "Tick.jpg", 150),              # family filter
    ("Q99004", "Маленький ёж", "Tiny hedgehog.jpg", 140),     # picture too small
]
BIRDS = [("Q5113", "Птица", "Bird.jpg", 300), ("Q25391", "Фламинго", "Flamingo.jpg", 150), ("Q2826", "Пингвин", "Penguin.jpg", 160),
         ("Q25488", "Сова", "Owl.jpg", 140), ("Q43624", "Павлин", "Peacock.jpg", 130), ("Q19125", "Колибри", "Hummingbird.jpg", 120)]
PAINTINGS = [  # item, title, file, sitelinks, painter, painter label
    ("Q12418", "Мона Лиза", "Mona Lisa.jpg", 200, "Q762", "Леонардо да Винчи"),
    ("Q45585", "Звёздная ночь", "Starry Night.jpg", 150, "Q5582", "Винсент Ван Гог"),
    ("Q185372", "Девушка с жемчужной серёжкой", "Girl with a Pearl Earring.jpg", 120, "Q41264", "Ян Вермеер"),
    ("Q219831", "Ночной дозор", "Night Watch.jpg", 110, "Q5598", "Рембрандт"),
    ("Q151047", "Рождение Венеры", "Birth of Venus.jpg", 140, "Q5669", "Сандро Боттичелли"),   # family filter
    ("Q211188", "Охотники на снегу", "Hunters in the Snow.jpg", 90, "Q43270", "Питер Брейгель Старший"),
    ("Q1137254", "Девятый вал", "Ninth Wave.jpg", 80, "Q186205", "Иван Айвазовский"),
    ("Q4236813", "Утро в сосновом лесу", "Morning in a Pine Forest.jpg", 70, "Q182976", "Иван Шишкин"),
    ("Q4236813", "Утро в сосновом лесу", "Morning in a Pine Forest.jpg", 70, "Q2577453", "Константин Савицкий"),  # two painters
    ("Q731978", "Бурлаки на Волге", "Barge Haulers.jpg", 75, "Q153725", "Илья Репин"),
]
DOGS = [("Q38280", "Немецкая овчарка", "German Shepherd.jpg", 90), ("Q38904", "Лабрадор-ретривер", "Labrador.jpg", 85),
        ("Q39275", "Хаски", "Husky.jpg", 80), ("Q37734", "Такса", "Dachshund.jpg", 70), ("Q38571", "Пудель", "Poodle.jpg", 70),
        ("Q39135", "Корги", "Corgi.jpg", 60), ("Q99005", "Пудель", "Poodle 2.jpg", 40)]        # same label twice
CATS = [("Q42575", "Сиамская кошка", "Siamese cat.jpg", 60), ("Q28959", "Персидская кошка", "Persian cat.jpg", 55),
        ("Q41213", "Мейн-кун", "Maine Coon.jpg", 50), ("Q187402", "Сфинкс", "Sphynx.jpg", 45)]
MOUNTAINS = [("Q513", "Эверест", "Everest.jpg", 200), ("Q7296", "Килиманджаро", "Kilimanjaro.jpg", 150), ("Q39231", "Фудзияма", "Fuji.jpg", 140),
             ("Q4115189", "Маттерхорн", "Matterhorn.jpg", 100), ("Q131225", "Эльбрус", "Elbrus.jpg", 120), ("Q524", "Везувий", "Vesuvius.jpg", 110)]
INSTRUMENTS = [("Q8355", "Скрипка", "Violin.jpg", 150), ("Q5994", "Фортепиано", "Piano.jpg", 160), ("Q6607", "Гитара", "Guitar.jpg", 160),
               ("Q8338", "Труба", "Trumpet.jpg", 120), ("Q8371", "Барабан", "Drum.jpg", 110), ("Q47369", "Арфа", "Harp.jpg", 100)]
TECH = [  # item, label, file, sitelinks, class (as the value column is unused, group goes through rows(value=False) + group)
    ("Q211637", "Boeing 747", "Boeing 747.jpg", 90, "Q15056995"), ("Q5788", "Конкорд", "Concorde.jpg", 95, "Q15056995"),
    ("Q4153", "Airbus A380", "A380.jpg", 85, "Q15056995"), ("Q1137", "Ту-144", "Tu-144.jpg", 60, "Q15056995"),
    ("Q190537", "Volkswagen Käfer", "Beetle.jpg", 80, "Q3231690"), ("Q26685", "Ford Model T", "Model T.jpg", 85, "Q3231690"),
    ("Q47423", "ВАЗ-2101", "VAZ-2101.jpg", 55, "Q3231690"), ("Q186050", "«Восток-1»", "Vostok.jpg", 90, "Q40218"),
    ("Q190", "«Буран»", "Buran.jpg", 80, "Q40218"), ("Q45910", "«Сатурн-5»", "Saturn V.jpg", 85, "Q697175"),
    ("Q209585", "«Союз»", "Soyuz rocket.jpg", 75, "Q697175")]
DISHES = [("Q177", "Пицца", "Pizza.jpg", 150), ("Q46383", "Суши", "Sushi.jpg", 140), ("Q192062", "Борщ", "Borscht.jpg", 100),
          ("Q133981", "Паэлья", "Paella.jpg", 90), ("Q13360264", "Пельмени", "Pelmeni.jpg", 80), ("Q181706", "Блины", "Bliny.jpg", 85)]


def licence(name):
    """extmetadata for a file name (the bad ones by their names)."""
    if "NonFree" in name:
        return {"LicenseShortName": {"value": "Fair use"}, "NonFree": {"value": "true"}, "Artist": {"value": "Someone"}}
    if "No author" in name:
        return {"LicenseShortName": {"value": "CC BY-SA 4.0"}, "Artist": {"value": ""}}
    if "Restricted" in name:
        return {"LicenseShortName": {"value": "CC BY 4.0"}, "Artist": {"value": "A"}, "Restrictions": {"value": "trademarked"}}
    if "Penguin" in name:
        return {"LicenseShortName": {"value": "CC BY-NC 2.0"}, "Artist": {"value": "B"}}
    if any(k in name for k in ("Mona", "Starry", "Night Watch", "Pearl", "Hunters", "Ninth", "Barge", "Morning", "Venus")):
        return {"LicenseShortName": {"value": "Public domain"}, "Artist": {"value": "<a href=\"//x\">Painter</a> (1500)"}}
    if "Owl" in name:
        return {"LicenseShortName": {"value": "CC0"}, "Artist": {"value": "Unknown author"}}
    return {"LicenseShortName": {"value": "CC BY-SA 3.0"},
            "Artist": {"value": "<a href=\"//commons.wikimedia.org/wiki/User:X\">Фотограф &amp; Ко</a> " + "очень длинное имя " * 0}}


def answer(query):
    if "wd:Q570116" in query: return rows(LANDMARKS, value=True)
    if "wd:Q5113 }" in query and "FILTER NOT EXISTS" in query: return rows(ANIMALS)
    if "wdt:P171+ wd:Q5113 ." in query: return rows(BIRDS)
    if "wd:Q3305213" in query: return rows(PAINTINGS, value=True)
    if "wd:Q39367" in query: return rows(DOGS)
    if "wd:Q43577" in query: return rows(CATS)
    if "wd:Q8502" in query: return rows(MOUNTAINS)
    if "wd:Q34379" in query: return rows(INSTRUMENTS)
    if "wd:Q746549" in query: return rows(DISHES)
    if "wd:Q15056995" in query:
        out = rows([t[:4] for t in TECH])
        for b, t in zip(out, TECH): b["group"] = ent(t[4])
        return out
    return []


class Handler(BaseHTTPRequestHandler):
    fail = set()
    seen = []
    api = []

    def _json(self, obj, ctype="application/json"):
        raw = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _sparql(self, q):
        Handler.seen.append(q)
        if any(f in q for f in Handler.fail):
            self.send_response(400); self.end_headers(); self.wfile.write(b"MalformedQueryException (simulated)"); return
        b = answer(q)
        self._json({"head": {"vars": sorted(set(k for r in b for k in r))}, "results": {"bindings": b}}, "application/sparql-results+json")

    def _api(self, params):
        Handler.api.append(params)
        titles = params.get("titles", [""])[0].split("|")
        pages, normalized = [], []
        for t in titles:
            n = t.replace("_", " ")
            if n != t:
                normalized.append({"from": t, "to": n})
            name = n[5:]
            small = "Tiny" in name
            pages.append({"title": n, "imageinfo": [{"width": 200 if small else 1600, "height": 150 if small else 1200, "mime": "image/jpeg",
                                                      "extmetadata": licence(name)}]})
        self._json({"batchcomplete": True, "query": {"normalized": normalized, "pages": pages}})

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(u.query)
        if u.path.endswith("/api.php"):
            self._api(params)
        else:
            self._sparql(params.get("query", [""])[0])

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        params = urllib.parse.parse_qs(body)
        if self.path.split("?")[0].endswith("/api.php"):
            self._api(params)
        else:
            self._sparql(params.get("query", [""])[0])

    def log_message(self, *a):
        pass


def start():
    srv = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % srv.server_address[1]
    return srv, base + "/sparql", base + "/w/api.php"
