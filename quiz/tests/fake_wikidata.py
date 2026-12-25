# -*- coding: utf-8 -*-
"""A tiny local stand-in for the Wikidata Query Service, for tests only.
It answers the pack's queries with canned SPARQL JSON, including deliberately bad rows
(two capitals, missing Russian labels, twin titles, titles that give the answer away...)."""
import json, threading, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

E = "http://www.wikidata.org/entity/"
XI = "http://www.w3.org/2001/XMLSchema#integer"


def ent(q): return {"type": "uri", "value": E + q}
def lit(s): return {"type": "literal", "xml:lang": "ru", "value": s}
def num(n): return {"type": "literal", "datatype": XI, "value": str(n)}


def rows_cap():
    data = [  # item, label, capital id, capital label, sitelinks, continent
        ("Q142", "Франция", "Q90", "Париж", 300, "Q46"), ("Q183", "Германия", "Q64", "Берлин", 290, "Q46"),
        ("Q38", "Италия", "Q220", "Рим", 280, "Q46"), ("Q29", "Испания", "Q2807", "Мадрид", 270, "Q46"),
        ("Q36", "Польша", "Q270", "Варшава", 260, "Q46"), ("Q211", "Латвия", "Q1773", "Рига", 250, "Q46"),
        ("Q17", "Япония", "Q1490", "Токио", 300, "Q48"), ("Q148", "Китай", "Q956", "Пекин", 300, "Q48"),
        ("Q668", "Индия", "Q987", "Нью-Дели", 290, "Q48"), ("Q869", "Таиланд", "Q1861", "Бангкок", 240, "Q48"),
        ("Q79", "Египет", "Q85", "Каир", 280, "Q15"), ("Q114", "Кения", "Q3870", "Найроби", 230, "Q15"),
        ("Q1028", "Марокко", "Q3551", "Рабат", 220, "Q15"), ("Q16", "Канада", "Q1930", "Оттава", 290, "Q49"),
        ("Q96", "Мексика", "Q1489", "Мехико", 270, "Q49"), ("Q419", "Перу", "Q2868", "Лима", 240, "Q18"),
        ("Q414", "Аргентина", "Q1486", "Буэнос-Айрес", 260, "Q18"), ("Q408", "Австралия", "Q3114", "Канберра", 290, "Q55643"),
        # ambiguous: two capitals -> must be rejected
        ("Q258", "ЮАР", "Q3926", "Претория", 250, "Q15"), ("Q258", "ЮАР", "Q5465", "Кейптаун", 250, "Q15"),
        # no Russian label of the capital cannot happen with the lang filter; a Q-id-looking label can
        ("Q9999", "Q9999", "Q9998", "Столица", 10, "Q46"),
    ]
    out = []
    for q, l, c, cl, sl, g in data:
        out.append({"item": ent(q), "itemLabel": lit(l), "value": ent(c), "valueLabel": lit(cl), "sl": num(sl), "group": ent(g)})
    return out


def people(rows, with_year=False):
    out = []
    for r in rows:
        b = {"item": ent(r[0]), "itemLabel": lit(r[1]), "value": ent(r[2]), "valueLabel": lit(r[3]), "sl": num(r[4])}
        if with_year:
            b["year"] = num(r[5])
        elif len(r) > 5 and r[5] is not None:
            b["near"] = num(r[5])
        out.append(b)
    return out


AUTHORS = [
    ("Q1", "Война и мир", "Q7243", "Лев Толстой", 150, 1828), ("Q2", "Преступление и наказание", "Q991", "Фёдор Достоевский", 140, 1821),
    ("Q3", "Мастер и Маргарита", "Q835", "Михаил Булгаков", 120, 1891), ("Q4", "Дон Кихот", "Q5682", "Мигель де Сервантес", 160, 1547),
    ("Q5", "Гамлет", "Q692", "Уильям Шекспир", 170, 1564), ("Q6", "Отцы и дети", "Q42831", "Иван Тургенев", 80, 1818),
    ("Q7", "1984", "Q3335", "Джордж Оруэлл", 130, 1903), ("Q8", "Улисс", "Q6882", "Джеймс Джойс", 100, 1882),
    ("Q9", "Тихий Дон", "Q42398", "Михаил Шолохов", 70, 1905), ("Q10", "Мёртвые души", "Q43718", "Николай Гоголь", 90, 1809),
    ("Q11", "Евгений Онегин", "Q7200", "Александр Пушкин", 95, 1799), ("Q12", "Обломов", "Q189526", "Иван Гончаров", 60, 1812),
    # two authors -> rejected
    ("Q13", "Двенадцать стульев", "Q190379", "Илья Ильф", 60, 1897), ("Q13", "Двенадцать стульев", "Q207036", "Евгений Петров", 60, 1902),
    # latin-only title -> rejected
    ("Q14", "The Waste Land", "Q37767", "Томас Элиот", 60, 1888),
    # title gives the answer away -> rejected
    ("Q15", "Дневник Анны Франк", "Q4583", "Анна Франк", 90, 1929),
]
FILMS = [  # item, title, director id, director, sitelinks, year
    ("Q47703", "Крёстный отец", "Q56094", "Фрэнсис Форд Коппола", 150, 1972), ("Q44578", "Титаник", "Q42574", "Джеймс Кэмерон", 160, 1997),
    ("Q83495", "Матрица", "Q9545711", "Лана Вачовски", 150, 1999), ("Q83495", "Матрица", "Q9544977", "Лилли Вачовски", 150, 1999),
    ("Q104123", "Криминальное чтиво", "Q3772", "Квентин Тарантино", 140, 1994), ("Q172241", "Побег из Шоушенка", "Q295964", "Фрэнк Дарабонт", 130, 1994),
    ("Q25188", "Начало", "Q25191", "Кристофер Нолан", 140, 2010), ("Q184843", "Бегущий по лезвию", "Q56005", "Ридли Скотт", 120, 1982),
    ("Q41483", "Хороший, плохой, злой", "Q164562", "Серджо Леоне", 110, 1966), ("Q2875", "Унесённые ветром", "Q51535", "Виктор Флеминг", 120, 1939),
    ("Q1070484", "Ирония судьбы, или С лёгким паром!", "Q55431", "Эльдар Рязанов", 70, 1975),
    ("Q1142292", "Бриллиантовая рука", "Q55402", "Леонид Гайдай", 65, 1969), ("Q1142292", "Бриллиантовая рука", "Q55402", "Леонид Гайдай", 65, 1968),
    ("Q1756993", "Солярис", "Q853", "Андрей Тарковский", 80, 1972), ("Q18407", "Список Шиндлера", "Q8877", "Стивен Спилберг", 140, 1993),
    # twin titles with the same year but different directors -> both rejected
    ("Q777001", "Двойник", "Q777101", "Первый Режиссёр", 61, 2013), ("Q777002", "Двойник", "Q777102", "Второй Режиссёр", 61, 2013),
]
OPERAS = [
    ("Q301", "Кармен", "Q56158", "Жорж Бизе", 90, 1838), ("Q302", "Травиата", "Q7317", "Джузеппе Верди", 85, 1813),
    ("Q303", "Волшебная флейта", "Q254", "Вольфганг Амадей Моцарт", 95, 1756), ("Q304", "Тоска", "Q7311", "Джакомо Пуччини", 80, 1858),
    ("Q305", "Севильский цирюльник", "Q9726", "Джоаккино Россини", 75, 1792), ("Q306", "Борис Годунов", "Q132682", "Модест Мусоргский", 60, 1839),
    ("Q307", "Пиковая дама", "Q7315", "Пётр Чайковский", 55, 1840), ("Q308", "Князь Игорь", "Q164004", "Александр Бородин", 50, 1833),
]
PAINTINGS = [
    ("Q401", "Мона Лиза", "Q762", "Леонардо да Винчи", 200, 1452), ("Q402", "Звёздная ночь", "Q5582", "Винсент Ван Гог", 150, 1853),
    ("Q403", "Крик", "Q41406", "Эдвард Мунк", 140, 1863), ("Q404", "Герника", "Q5593", "Пабло Пикассо", 130, 1881),
    ("Q405", "Рождение Венеры", "Q5669", "Сандро Боттичелли", 110, 1445), ("Q406", "Ночной дозор", "Q5598", "Рембрандт", 100, 1606),
    ("Q407", "Чёрный квадрат", "Q130777", "Казимир Малевич", 80, 1879), ("Q408", "Девятый вал", "Q102217", "Иван Айвазовский", 60, 1817),
    ("Q409", "Автопортрет Ван Гога с отрезанным ухом", "Q5582", "Винсент Ван Гог", 50, 1853),   # gives the answer away
]
SITES = [
    ("Q501", "Тадж-Махал", "Q668", "Индия", 180), ("Q502", "Мачу-Пикчу", "Q419", "Перу", 170), ("Q503", "Стоунхендж", "Q145", "Великобритания", 160),
    ("Q504", "Колизей", "Q38", "Италия", 170), ("Q505", "Ангкор-Ват", "Q424", "Камбоджа", 150), ("Q506", "Петра", "Q810", "Иордания", 150),
    ("Q507", "Чичен-Ица", "Q96", "Мексика", 140), ("Q508", "Версаль", "Q142", "Франция", 140),
    ("Q509", "Водопады Игуасу", "Q414", "Аргентина", 120), ("Q509", "Водопады Игуасу", "Q155", "Бразилия", 120),     # two countries
    ("Q510", "Исторический центр Кракова в Польше", "Q36", "Польша", 100),                                           # gives it away
]
ELEMENTS = [("Q556", "водород", "H", 1), ("Q560", "гелий", "He", 2), ("Q623", "углерод", "C", 6), ("Q627", "азот", "N", 7),
            ("Q629", "кислород", "O", 8), ("Q658", "натрий", "Na", 11), ("Q663", "алюминий", "Al", 13), ("Q677", "железо", "Fe", 26),
            ("Q753", "медь", "Cu", 29), ("Q1090", "серебро", "Ag", 47), ("Q897", "золото", "Au", 79), ("Q925", "ртуть", "Hg", 80),
            ("Q708", "свинец", "Pb", 82), ("Q1098", "уран", "U", 92), ("Q99999", "Q99999", "Xx", 99)]


# English labels (@en): a few real ones; the rest are a plain transliteration of the Russian label (enough for the
# tests); items whose Q-number ends in 7 have no English label (not used in English), Q9997 has a Cyrillic one.
REAL_EN = {"Q142": "France", "Q90": "Paris", "Q183": "Germany", "Q64": "Berlin", "Q17": "Japan", "Q1490": "Tokyo",
           "Q16": "Canada", "Q1930": "Ottawa", "Q408": "Australia", "Q3114": "Canberra"}
TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя", ["a", "b", "v", "g", "d", "e", "yo", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p",
                                                     "r", "s", "t", "u", "f", "kh", "ts", "ch", "sh", "shch", "", "y", "", "e", "yu", "ya"]))


def en_label(qid, ru):
    if qid in REAL_EN:
        return REAL_EN[qid]
    if qid.endswith("7"):
        return None
    if qid == "Q9997":
        return "Фу"
    out = "".join((TR.get(c.lower(), c).capitalize() if c.isupper() else TR.get(c, c)) for c in ru)
    return out


def add_en(rows):
    for r in rows:
        for k, lab in (("item", "itemLabel"), ("value", "valueLabel")):
            if k in r and lab in r:
                qid = r[k]["value"].rsplit("/", 1)[-1]
                e = en_label(qid, r[lab]["value"])
                if e:
                    r[lab + "En"] = {"type": "literal", "xml:lang": "en", "value": e}
    return rows


def answer(query):
    if "wdt:P36" in query: rows = rows_cap()
    elif "wdt:P50" in query: rows = people(AUTHORS)
    elif "wdt:P57" in query: rows = people(FILMS, with_year=True)
    elif "wdt:P246" in query:
        rows = [{"item": ent(q), "itemLabel": lit(l), "symbol": {"type": "literal", "value": s}, "num": num(n)} for q, l, s, n in ELEMENTS]
    elif "wdt:P86" in query: rows = people(OPERAS)
    elif "wdt:P170" in query: rows = people(PAINTINGS)
    elif "wdt:P1435" in query: rows = people(SITES)
    else: rows = []
    rows = add_en(rows)
    names = sorted(set(k for r in rows for k in r))
    return {"head": {"vars": names}, "results": {"bindings": rows}}


class Handler(BaseHTTPRequestHandler):
    fail = set()          # substrings: a query containing one of them gets a 500
    seen = []

    def _serve(self, query):
        Handler.seen.append(query)
        if any(f in query for f in Handler.fail):
            self.send_response(400); self.end_headers(); self.wfile.write(b"MalformedQueryException (simulated)"); return
        raw = json.dumps(answer(query)).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("query", [""])[0]
        self._serve(q)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        self._serve(urllib.parse.parse_qs(body).get("query", [""])[0])

    def log_message(self, *a):
        pass


def start():
    srv = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d/sparql" % srv.server_address[1]
