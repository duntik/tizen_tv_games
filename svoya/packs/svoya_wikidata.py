# -*- coding: utf-8 -*-
"""
Content pack for «Своя игра»: themes of five questions built from Wikidata facts by templates.

Served by the hub at /packs/svoya_wikidata.json in the game's data shape, version 1 (see src/engine.js):

    {"version": 1, "source": "wikidata", "title": "Энциклопедия", "counts": {"capital": 6, ...},
     "themes": [{"id": "capital-1", "title": "Столицы мира", "cat": "geo", "grp": "capital",
                 "src": "Wikidata (CC0)",
                 "qs": [{"q": "Столица государства Франция.", "a": "Париж"}, ... 5 questions, easy -> hard]}],
     "finals": [{"id": "f-capital", "title": "Столицы мира", "cat": "geo", "q": {...}}],
     "title_en": "Encyclopedia", "themes_en": [... the same templates with English labels ...], "finals_en": [...]}

English (for the English game): the same queries also return English labels (`?itemLabelEn`, `?valueLabelEn`);
every template has an English question text, and the English themes are built from the facts that have English
labels by the same rules (one value, no Q-ids, no Cyrillic, the question does not give the answer away). The TV
uses `themes_en` / `finals_en` when its language is English.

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
DESCRIPTION = "Своя игра: темы из Wikidata (столицы, авторы, годы фильмов, элементы, языки, валюты, оперы, картины, горы), по-русски и по-английски"
MAX_PROBLEMS = 0
VERSION = 1
MIN_THEMES = int(os.environ.get("SVOYA_WD_MIN_THEMES", "12"))
THEMES_PER_TEMPLATE = 6
TOP = 150                     # how many of the most famous facts of a template are used at most

_RU = """
  OPTIONAL { ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru") }
  OPTIONAL { ?value rdfs:label ?valueLabel . FILTER(LANG(?valueLabel) = "ru") }
  OPTIONAL { ?item rdfs:label ?itemLabelEn . FILTER(LANG(?itemLabelEn) = "en") }
  OPTIONAL { ?value rdfs:label ?valueLabelEn . FILTER(LANG(?valueLabelEn) = "en") }
"""

# every query returns ?item ?itemLabel ?value ?valueLabel ?sl (+ ?year / ?symbol / ?num / ?elev / ?range)
TEMPLATES = [
    {"key": "capital", "title": "Столицы мира", "cat": "geo", "title_en": "World Capitals", "q_en": "The capital of {item}.",
     # Q3624078 sovereign state, P36 capital, P576 dissolved
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P36 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Столица государства {item}.", "a": "{value}"},
    {"key": "capital_of", "title": "Чья это столица?", "cat": "geo", "same_query_as": "capital", "title_en": "Whose Capital?", "q_en": "{value} is the capital of this country.",
     "q": "Город {value} — столица этой страны.", "a": "{item}"},
    {"key": "author", "title": "Кто написал?", "cat": "lit", "title_en": "Who Wrote It?", "q_en": 'The author of "{item}".',
     # Q7725634 literary work, Q8261 novel, Q25379 play; P50 author
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  VALUES ?cls { wd:Q7725634 wd:Q8261 wd:Q25379 }
  ?item wdt:P31 ?cls ; wdt:P50 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 40)
  ?value wdt:P31 wd:Q5 .
""" + _RU + "}",
     "q": "Автор произведения «{item}».", "a": "{value}", "person": True},
    {"key": "film_year", "title": "Кино: год выхода", "cat": "film", "title_en": "Films: Release Year", "q_en": 'The year "{item}", directed by {value}, came out.',
     # Q11424 film, P57 director, P577 publication date
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl (MIN(YEAR(?date)) AS ?year) WHERE {
  ?item wdt:P31 wd:Q11424 ; wdt:P57 ?value ; wdt:P577 ?date ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 60)
""" + _RU + "} GROUP BY ?item ?itemLabel ?value ?valueLabel ?sl",
     "q": "В каком году вышел фильм «{item}» (режиссёр — {value})?", "a": "{year}", "multi_ok": True},
    {"key": "director", "title": "Режиссёры", "cat": "film", "same_query_as": "film_year", "title_en": "Film Directors", "q_en": 'The director of "{item}" ({year}).',
     "q": "Режиссёр фильма «{item}» ({year}).", "a": "{value}", "person": True},
    {"key": "element", "title": "Химические элементы", "cat": "science", "title_en": "Chemical Elements", "q_en": "The chemical element with the symbol {symbol}.",
     # Q11344 chemical element, P246 element symbol, P1086 atomic number
     "query": """
SELECT ?item ?itemLabel ?symbol ?num ?sl WHERE {
  ?item wdt:P31 wd:Q11344 ; wdt:P246 ?symbol ; wdt:P1086 ?num ; wikibase:sitelinks ?sl .
  FILTER(?num <= 100)
  ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru")
}""",
     "q": "Химический элемент с символом {symbol}.", "a": "{item}", "rank_by": "num"},
    {"key": "language", "title": "Языки стран", "cat": "words", "title_en": "Languages of the World", "q_en": "The only official language of {item}.",
     # P37 official language
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P37 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Единственный официальный язык государства {item}.", "a": "{value}"},
    {"key": "currency", "title": "Валюты", "cat": "geo", "title_en": "Currencies", "q_en": "The currency of {item}.",
     # P38 currency
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P38 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Валюта государства {item}.", "a": "{value}"},
    {"key": "opera", "title": "Оперы", "cat": "music", "title_en": "Operas", "q_en": 'The composer of the opera "{item}".',
     # Q1344 opera, P86 composer
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q1344 ; wdt:P86 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 20)
""" + _RU + "}",
     "q": "Композитор оперы «{item}».", "a": "{value}", "person": True},
    {"key": "painting", "title": "Картины", "cat": "art", "title_en": "Paintings", "q_en": 'The painter of "{item}".',
     # Q3305213 painting, P170 creator
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3305213 ; wdt:P170 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 25)
  ?value wdt:P31 wd:Q5 .
""" + _RU + "}",
     "q": "Автор картины «{item}».", "a": "{value}", "person": True},
    {"key": "highpoint", "title": "Высшие точки стран", "cat": "geo", "title_en": "Highest Points", "q_en": "The highest point of {item}.",
     # P610 highest point
     "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P610 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
""" + _RU + "}",
     "q": "Высочайшая точка государства {item}.", "a": "{value}"},
    {"key": "peak", "title": "Горные вершины", "cat": "geo", "title_en": "Mountain Peaks", "q_en": "A peak {elev} m high in this range: {value}.",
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


_STOP = ("язык", "языки", "гора", "город", "остров", "language", "mount", "mountain", "city", "island", "the")


def _en(label):
    return bool(label) and not _QID.match(label) and not _CYR.search(label) and bool(re.search(r"[A-Za-z]", label))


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
            f = facts[item] = {"id": item, "item": _clean(row.get("itemLabel")), "item_en": _clean(row.get("itemLabelEn")),
                               "values": {}, "values_en": {}, "sl": 0,
                               "year": None, "symbol": _clean(row.get("symbol")), "num": row.get("num"), "elev": None}
        if isinstance(row.get("sl"), (int, float)):
            f["sl"] = max(f["sl"], int(row["sl"]))
        if isinstance(row.get("year"), (int, float)):
            f["year"] = int(row["year"]) if f["year"] is None else min(f["year"], int(row["year"]))
        if isinstance(row.get("elev"), (int, float)):
            f["elev"] = int(round(row["elev"]))
        if row.get("value"):
            f["values"][row["value"]] = _clean(row.get("valueLabel"))
            f["values_en"][row["value"]] = _clean(row.get("valueLabelEn"))
    return facts


def make_questions(facts, tpl, lang="ru"):
    out = []
    labels = {}
    en = lang == "en"
    ok = _en if en else _ru
    ik, vk = ("item_en", "values_en") if en else ("item", "values")
    for f in facts.values():
        labels.setdefault(f[ik].lower(), set()).add(f["id"])
    for f in facts.values():
        if not ok(f[ik]):
            continue
        if len(labels.get(f[ik].lower(), ())) > 1:          # two items with the same title: ambiguous
            continue
        vals = list(f[vk].items())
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
            if not ok(value):
                continue
        if "{year}" in tpl["q"] + tpl["a"] and not (f["year"] and 1890 <= f["year"] <= 2030):
            continue
        if "{elev}" in tpl["q"] and not (f["elev"] and 300 <= f["elev"] <= 8900):
            continue
        fmt = {"item": f[ik], "value": value, "year": f["year"], "symbol": f["symbol"],
               "elev": "{:,}".format(f["elev"] or 0) if en else "{:,}".format(f["elev"] or 0).replace(",", "\u2009")}
        q = tpl["q_en" if en else "q"].format(**fmt)
        a = str(tpl["a"].format(**fmt))
        a = a[:1].upper() + a[1:]
        if not a or len(a) > 60 or len(q) > 170:
            continue
        if _gives_away(q, a):
            continue
        item = {"q": q, "a": a}
        if en:
            if a.endswith(" language") and len(a) > 13:
                item["alt"] = [a[:-9]]
            elif " " in a and tpl["key"] == "currency":
                item["alt"] = [a.split(" ")[-1]]          # «Japanese yen» -> «yen»
            if tpl.get("person") and " " in a:
                last = a.split(" ")[-1]
                if len(last) >= 4 and _en(last):
                    item["alt"] = [last]
            rank = -(f["num"] or 999) if tpl.get("rank_by") == "num" else f["sl"]
            out.append((rank, f["id"], item))
            continue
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


def themes_from(questions, tpl, rng, lang="ru"):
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
        base = tpl["title_en"] if lang == "en" else tpl["title"]
        title = base if t == 0 else "%s · %d" % (base, t + 1)
        themes.append({"id": "%s%s-%d" % ("en-" if lang == "en" else "", tpl["key"], t + 1), "title": title, "cat": tpl["cat"], "grp": tpl["key"],
                       "src": "Wikidata (CC0)", "qs": [bands[k][t] for k in range(5)]})
    final = None
    left = bands[2][n:] + bands[3][n:]
    if left:
        final = {"id": ("f-en-" if lang == "en" else "f-") + tpl["key"], "title": tpl["title_en"] if lang == "en" else tpl["title"],
                 "cat": tpl["cat"], "src": "Wikidata (CC0)", "q": left[0]}
    return themes, final


def build(ctx):
    rng = random.Random(NAME)            # stable between builds of the same data
    rng_en = random.Random(NAME + "-en")
    cache, themes, finals, counts = {}, [], [], {}
    themes_en, finals_en, counts_en = [], [], {}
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
        th, fin = themes_from(make_questions(facts, tpl, "en"), tpl, rng_en, "en")
        counts_en[tpl["key"]] = len(th)
        themes_en += th
        if fin:
            finals_en.append(fin)
    if len(themes) < MIN_THEMES:
        raise RuntimeError("only %d themes (need %d) — keeping the previous copy" % (len(themes), MIN_THEMES))
    ctx.log("English: %d themes, %d finals" % (len(themes_en), len(finals_en)))
    return {"version": VERSION, "source": "wikidata", "title": "Энциклопедия", "counts": counts, "themes": themes, "finals": finals,
            "title_en": "Encyclopedia", "counts_en": counts_en, "themes_en": themes_en, "finals_en": finals_en}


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
    for t in data.get("themes_en", []):
        name = t.get("id", "?")
        if t.get("id") in seen_ids:
            p.append("duplicate theme id " + name)
        seen_ids.add(t.get("id"))
        if not _en(t.get("title", "")):
            p.append("bad English title " + name)
        if len(t.get("qs", [])) != 5:
            p.append("%s: %d questions" % (name, len(t.get("qs", []))))
        for q in t.get("qs", []):
            if _CYR.search(q.get("q", "") + str(q.get("a", ""))) or not q.get("a") or _QID.match(str(q.get("a"))):
                p.append("%s: bad English question %r" % (name, q))
            if q.get("q") in seen_q:
                p.append("duplicate question: " + q.get("q", "")[:50])
            seen_q.add(q.get("q"))
    for f in data.get("finals_en", []):
        if not f.get("q") or not f["q"].get("a") or _CYR.search(str(f["q"].get("q", ""))):
            p.append("bad English final " + str(f.get("id")))
    return p
