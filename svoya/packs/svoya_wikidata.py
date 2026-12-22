# -*- coding: utf-8 -*-
"""
Content pack for «Своя игра»: themes of five questions built from Wikidata facts by templates.

Served by the hub at /packs/svoya_wikidata.json in the game's data shape, version 1 (see src/engine.js):

    {"version": 1, "source": "wikidata", "title": "Энциклопедия", "counts": {"capital": 6, ...},
     "themes": [{"id": "capital-1", "title": "Столицы мира", "cat": "geo", "grp": "capital",
                 "src": "Wikidata (CC0)",
                 "qs": [{"q": "Столица государства Франция.", "a": "Париж"}, ... 5 questions, easy -> hard]}],
     "finals": [{"id": "f-capital", "title": "Столицы мира", "cat": "geo", "q": {...}}]}

How: one SPARQL query per template returns facts (item, value, sitelinks). A fact is kept only when the item has
exactly ONE value, both have Russian labels and the question does not give the answer away. Facts are ranked by
popularity (Wikipedia sitelinks): the top of the list is easy, the tail is hard. The ranked list is cut into five
bands and every theme takes one fact from each band, so 100 is a famous fact and 500 a rare one.

NOTE: the SPARQL below was written from knowledge of the Wikidata model and has NOT been executed against the real
service (the development machine cannot reach query.wikidata.org). It is tested against canned rows
(tests/fake_wikidata.py). Run once on the home server and look at the summary:

    python3 server.py --packs-dir <this folder> --build-pack svoya_wikidata --out /tmp/sw.json

A template whose query fails is skipped (logged); the build fails only when too few themes remain.
Wikidata data is CC0.
"""

import os
import random
import re

NAME = "svoya_wikidata"
TTL_HOURS = 24 * 14
DESCRIPTION = "Своя игра: темы из Wikidata (столицы, авторы, годы фильмов, элементы, языки, валюты, оперы, картины, горы)"
MAX_PROBLEMS = 0
VERSION = 1
MIN_THEMES = int(os.environ.get("SVOYA_WD_MIN_THEMES", "12"))
THEMES_PER_TEMPLATE = 6
TOP = 150                     # how many of the most famous facts of a template are used at most

_RU = """
  ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru")
  ?value rdfs:label ?valueLabel . FILTER(LANG(?valueLabel) = "ru")
"""

# every query returns ?item ?itemLabel ?value ?valueLabel ?sl (+ ?year / ?symbol / ?num / ?elev / ?range)
TEMPLATES = [
    {"key": "capital", "title": "Столицы мира", "cat": "geo",
     # Q3624078 sovereign state, P36 capital, P576 dissolved
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P36 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Столица государства {item}.", "a": "{value}"},
    {"key": "capital_of", "title": "Чья это столица?", "cat": "geo", "same_query_as": "capital",
     "q": "Город {value} — столица этой страны.", "a": "{item}"},
    {"key": "author", "title": "Кто написал?", "cat": "lit",
     # Q7725634 literary work, Q8261 novel, Q25379 play; P50 author
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  VALUES ?cls { wd:Q7725634 wd:Q8261 wd:Q25379 }
  ?item wdt:P31 ?cls ; wdt:P50 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 40)
  ?value wdt:P31 wd:Q5 .
""" + _RU + "}",
     "q": "Автор произведения «{item}».", "a": "{value}", "person": True},
    {"key": "film_year", "title": "Кино: год выхода", "cat": "film",
     # Q11424 film, P57 director, P577 publication date
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl (MIN(YEAR(?date)) AS ?year) WHERE {
  ?item wdt:P31 wd:Q11424 ; wdt:P57 ?value ; wdt:P577 ?date ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 60)
""" + _RU + "} GROUP BY ?item ?itemLabel ?value ?valueLabel ?sl",
     "q": "В каком году вышел фильм «{item}» (режиссёр — {value})?", "a": "{year}", "multi_ok": True},
    {"key": "director", "title": "Режиссёры", "cat": "film", "same_query_as": "film_year",
     "q": "Режиссёр фильма «{item}» ({year}).", "a": "{value}", "person": True},
    {"key": "element", "title": "Химические элементы", "cat": "science",
     # Q11344 chemical element, P246 element symbol, P1086 atomic number
     "query": """
SELECT ?item ?itemLabel ?symbol ?num ?sl WHERE {
  ?item wdt:P31 wd:Q11344 ; wdt:P246 ?symbol ; wdt:P1086 ?num ; wikibase:sitelinks ?sl .
  FILTER(?num <= 100)
  ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru")
}""",
     "q": "Химический элемент с символом {symbol}.", "a": "{item}", "rank_by": "num"},
    {"key": "language", "title": "Языки стран", "cat": "words",
     # P37 official language
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P37 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Единственный официальный язык государства {item}.", "a": "{value}"},
    {"key": "currency", "title": "Валюты", "cat": "geo",
     # P38 currency
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P38 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Валюта государства {item}.", "a": "{value}"},
    {"key": "opera", "title": "Оперы", "cat": "music",
     # Q1344 opera, P86 composer
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q1344 ; wdt:P86 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 20)
""" + _RU + "}",
     "q": "Композитор оперы «{item}».", "a": "{value}", "person": True},
    {"key": "painting", "title": "Картины", "cat": "art",
     # Q3305213 painting, P170 creator
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3305213 ; wdt:P170 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 25)
  ?value wdt:P31 wd:Q5 .
""" + _RU + "}",
     "q": "Автор картины «{item}».", "a": "{value}", "person": True},
    {"key": "highpoint", "title": "Высшие точки стран", "cat": "geo",
     # P610 highest point
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P610 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Высочайшая точка государства {item}.", "a": "{value}"},
    {"key": "peak", "title": "Горные вершины", "cat": "geo",
     # Q8502 mountain, P2044 elevation above sea level (metres), P4552 mountain range
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl (MAX(?e) AS ?elev) WHERE {
  ?item wdt:P31 wd:Q8502 ; wdt:P2044 ?e ; wdt:P4552 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 35)
""" + _RU + "} GROUP BY ?item ?itemLabel ?value ?valueLabel ?sl",
     "q": "Вершина высотой {elev} м, горная система — {value}.", "a": "{item}", "multi_ok": True},
]

_QID = re.compile(r"^[QPL]\d+$")
_CYR = re.compile(r"[А-Яа-яЁё]")
_WORD = re.compile(r"[A-Za-zА-Яа-яЁё]+")


def _clean(s):
    return re.sub(r"\s+", " ", str(s if s is not None else "")).strip()


def _ru(label):
    return bool(label) and not _QID.match(label) and bool(_CYR.search(label))


_STOP = ("язык", "языки", "гора", "город", "остров")


def _gives_away(text, answer):
    words = _WORD.findall(text.lower().replace("ё", "е"))
    for w in _WORD.findall(answer.lower().replace("ё", "е")):
        if len(w) < 4 or w in _STOP:
            continue
        stem = w[:max(4, len(w) - 2)]
        if any(t.startswith(stem) for t in words):
            return True
    return False


def collect(rows):
    """rows of one query -> {item: fact} with every distinct value kept (to reject ambiguous items)"""
    facts = {}
    for row in rows:
        item = row.get("item")
        if not item:
            continue
        f = facts.get(item)
        if f is None:
            f = facts[item] = {"id": item, "item": _clean(row.get("itemLabel")), "values": {}, "sl": 0,
                               "year": None, "symbol": _clean(row.get("symbol")), "num": row.get("num"), "elev": None}
        if isinstance(row.get("sl"), (int, float)):
            f["sl"] = max(f["sl"], int(row["sl"]))
        if isinstance(row.get("year"), (int, float)):
            f["year"] = int(row["year"]) if f["year"] is None else min(f["year"], int(row["year"]))
        if isinstance(row.get("elev"), (int, float)):
            f["elev"] = int(round(row["elev"]))
        if row.get("value"):
            f["values"][row["value"]] = _clean(row.get("valueLabel"))
    return facts


def make_questions(facts, tpl):
    out = []
    labels = {}
    for f in facts.values():
        labels.setdefault(f["item"].lower(), set()).add(f["id"])
    for f in facts.values():
        if not _ru(f["item"]):
            continue
        if len(labels.get(f["item"].lower(), ())) > 1:          # two items with the same title: ambiguous
            continue
        vals = list(f["values"].items())
        if tpl["key"] == "element":
            if not re.match(r"^[A-Z][a-z]{0,2}$", f["symbol"] or ""):
                continue
            value = ""
        else:
            if len(vals) != 1 and not tpl.get("multi_ok"):
                continue
            if not vals:
                continue
            value = vals[0][1]
            if not _ru(value):
                continue
        if "{year}" in tpl["q"] + tpl["a"] and not (f["year"] and 1890 <= f["year"] <= 2030):
            continue
        if "{elev}" in tpl["q"] and not (f["elev"] and 300 <= f["elev"] <= 8900):
            continue
        fmt = {"item": f["item"], "value": value, "year": f["year"], "symbol": f["symbol"],
               "elev": "{:,}".format(f["elev"] or 0).replace(",", "\u2009")}
        q = tpl["q"].format(**fmt)
        a = str(tpl["a"].format(**fmt))
        a = a[:1].upper() + a[1:]
        if not a or len(a) > 60 or len(q) > 170:
            continue
        if _gives_away(q, a):
            continue
        item = {"q": q, "a": a}
        if a.endswith(" язык") and len(a) > 9:
            item["alt"] = [a[:-5]]
        elif " " in a and tpl["key"] in ("currency", "language"):
            item["alt"] = [a.split(" ")[-1]]          # «Японская иена» -> «иена»
        if tpl.get("person") and " " in a:
            last = a.split(" ")[-1]
            if len(last) >= 4 and _ru(last):
                item["alt"] = [last]
        rank = -(f["num"] or 999) if tpl.get("rank_by") == "num" else f["sl"]
        out.append((rank, f["id"], item))
    out.sort(key=lambda t: (-t[0], t[1]))
    return [t[2] for t in out]


def themes_from(questions, tpl, rng):
    """cut the ranked list into five bands; theme k takes one question from each band"""
    qs = questions[:TOP]
    size = len(qs) // 5
    n = min(THEMES_PER_TEMPLATE, size - 1 if size > 1 else size)     # one fact per band is kept for a final
    if n < 1:
        return [], None
    bands = [qs[i * size:(i + 1) * size] for i in range(5)]
    for b in bands:
        rng.shuffle(b)
    themes = []
    for t in range(n):
        title = tpl["title"] if t == 0 else "%s · %d" % (tpl["title"], t + 1)
        themes.append({"id": "%s-%d" % (tpl["key"], t + 1), "title": title, "cat": tpl["cat"], "grp": tpl["key"],
                       "src": "Wikidata (CC0)", "qs": [bands[k][t] for k in range(5)]})
    final = None
    left = bands[2][n:] + bands[3][n:]
    if left:
        final = {"id": "f-" + tpl["key"], "title": tpl["title"], "cat": tpl["cat"], "src": "Wikidata (CC0)", "q": left[0]}
    return themes, final


def build(ctx):
    rng = random.Random(NAME)            # stable between builds of the same data
    cache, themes, finals, counts = {}, [], [], {}
    for tpl in TEMPLATES:
        qkey = tpl.get("same_query_as", tpl["key"])
        if qkey not in cache:
            src = next(t for t in TEMPLATES if t["key"] == qkey)
            try:
                cache[qkey] = collect(ctx.sparql(src["query"]))
                ctx.log("%s: %d facts" % (qkey, len(cache[qkey])))
            except Exception as e:                       # one broken template must not kill the pack
                ctx.log("%s: query failed: %s" % (qkey, e))
                cache[qkey] = None
        facts = cache[qkey]
        if not facts:
            continue
        qs = make_questions(facts, tpl)
        th, fin = themes_from(qs, tpl, rng)
        counts[tpl["key"]] = len(th)
        themes += th
        if fin:
            finals.append(fin)
    if len(themes) < MIN_THEMES:
        raise RuntimeError("only %d themes (need %d) — keeping the previous copy" % (len(themes), MIN_THEMES))
    return {"version": VERSION, "source": "wikidata", "title": "Энциклопедия", "counts": counts, "themes": themes, "finals": finals}


def validate(data):
    p = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    seen_ids, seen_q = set(), set()
    for t in data.get("themes", []):
        name = t.get("id", "?")
        if t.get("id") in seen_ids:
            p.append("duplicate theme id " + name)
        seen_ids.add(t.get("id"))
        if not _ru(t.get("title", "")):
            p.append("bad title " + name)
        if len(t.get("qs", [])) != 5:
            p.append("%s: %d questions" % (name, len(t.get("qs", []))))
        for q in t.get("qs", []):
            if not _CYR.search(q.get("q", "")) or not q.get("a"):
                p.append("%s: bad question %r" % (name, q))
            elif _QID.match(str(q["a"])):
                p.append("%s: Q-id as answer" % name)
            if q.get("q") in seen_q:
                p.append("duplicate question: " + q.get("q", "")[:50])
            seen_q.add(q.get("q"))
    for f in data.get("finals", []):
        if not f.get("q") or not f["q"].get("a"):
            p.append("bad final " + str(f.get("id")))
    return p
