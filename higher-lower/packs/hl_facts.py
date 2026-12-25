# -*- coding: utf-8 -*-
"""
Content pack for the game «Больше-меньше» (higher / lower).

Served by the hub at  /packs/hl_facts.json  as

    {"version": 1, "built": "2026-12-19", "source": "wikidata",
     "categories": [
       {"id": "mountains", "title": "Высота гор", "q": "Гора — выше или ниже?",
        "measure": "высота", "hi": "Выше", "lo": "Ниже", "fmt": "m",
        "asof": null, "gap": {"mode": "ratio", "min": 1.06, "max": 2.6},
        "title_en": "Mountains", "q_en": "Mountain — higher or lower?", "measure_en": "height",
        "hi_en": "Higher", "lo_en": "Lower", "asof_en": null,
        "items": [{"id": "Q513", "name": "Джомолунгма", "v": 8849, "sub": "Непал",
                   "name_en": "Mount Everest", "sub_en": "Nepal",
                   "img": "https://commons.wikimedia.org/wiki/Special:FilePath/...?width=640"},
                  ...]},
       ...]}

English (BRIEF3): the *_en fields are the English twins, in the same pack. Items keep
needing a Russian label; name_en / sub_en are added when Wikidata has a clean
English label, and the game's English mode shows only items that have name_en.

fmt:  people | km2 | m | km | year            (the game formats the number)
gap:  pairs are only asked when the two values differ by at least `min` and at
      most `max` - as a ratio (mode "ratio") or as a difference (mode "abs").

The game merges this with its bundled starter set category by category
(same `id` -> the hub version wins), so a category that fails to build here
is simply left out and the bundled one keeps working.

!!  The SPARQL below was written from knowledge of the Wikidata model and has
!!  NOT been run against query.wikidata.org (the build machine cannot reach
!!  it). build() and validate() are tested against canned results only. Run
!!      python3 server.py --packs-dir <this folder> --build-pack hl_facts --out /tmp/hl.json
!!  on the home server and read the per-category log before relying on it.
"""

import re
import time

NAME = "hl_facts"
TTL_HOURS = 24 * 7
DESCRIPTION = "Больше-меньше: население, площадь, высоты, длины, годы (Wikidata)"
MAX_PROBLEMS = 0            # build() already drops bad rows; anything validate() finds is a bug

VERSION = 1
MIN_ITEMS = 25              # a category with fewer good items is left out
MAX_ITEMS = 220             # per category, the most notable ones (by sitelink count)
MIN_CATEGORIES = 4          # fewer than this = something is badly wrong, fail the build

# --- SPARQL building blocks -------------------------------------------------
# Labels are taken straight from rdfs:label in Russian, so an item without a
# Russian label never comes back (the label service would return its Q-id).
# The English label (?itemEn) is optional: an item without one is simply Russian-only.
LABEL = ('?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru") '
         'OPTIONAL { ?item rdfs:label ?itemEn . FILTER(LANG(?itemEn) = "en") }')
SUB_EN = 'OPTIONAL { ?subItem rdfs:label ?subEn . FILTER(LANG(?subEn) = "en") }'
COUNTRY = ('OPTIONAL { ?item wdt:P17 ?subItem . ?subItem rdfs:label ?subLabel . '
           'FILTER(LANG(?subLabel) = "ru") ' + SUB_EN + ' }')
IMAGE = 'OPTIONAL { ?item wdt:P18 ?img }'


def quantity(prop):
    """Best-rank value of a quantity property, normalised to SI units (m, m2)."""
    return ("?item p:%s ?st . ?st a wikibase:BestRank ; "
            "psn:%s/wikibase:quantityAmount ?si ." % (prop, prop))


def year_of(prop):
    """Best-rank date with at least year precision -> ?v = the year."""
    return ("?item p:%s ?st . ?st a wikibase:BestRank ; psv:%s ?node . "
            "?node wikibase:timeValue ?date ; wikibase:timePrecision ?prec . "
            "FILTER(?prec >= 9) BIND(YEAR(?date) AS ?v)" % (prop, prop))


Q_COUNTRY_POP = """# hl:country_pop
SELECT ?item ?itemLabel ?v ?sl ?img WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P297 ?iso ; wdt:P1082 ?v ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?gone }
  OPTIONAL { ?item wdt:P41 ?img }
  %s
}""" % LABEL

Q_COUNTRY_AREA = """# hl:country_area
SELECT ?item ?itemLabel ?v ?sl ?img WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P297 ?iso ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?gone }
  %s
  BIND(?si / 1000000 AS ?v)
  OPTIONAL { ?item wdt:P41 ?img }
  %s
}""" % (quantity("P2046"), LABEL)

CITY_TYPES = "VALUES ?type { wd:Q515 wd:Q1549591 wd:Q5119 wd:Q1637706 wd:Q174844 }"

Q_CITY_POP = """# hl:city_pop
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  %s
  ?item wdt:P31 ?type ; wikibase:sitelinks ?sl ; wdt:P1082 ?v .
  FILTER(?sl >= 120) FILTER(?v >= 300000)
  %s
  %s
  %s
}""" % (CITY_TYPES, COUNTRY, IMAGE, LABEL)

Q_MOUNTAINS = """# hl:mountains
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  VALUES ?type { wd:Q8502 wd:Q8072 wd:Q169358 wd:Q207326 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 45)
  %s
  BIND(?si AS ?v)
  %s
  %s
  %s
}""" % (quantity("P2044"), COUNTRY, IMAGE, LABEL)

Q_BUILDINGS = """# hl:buildings
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  VALUES ?type { wd:Q11303 wd:Q12518 wd:Q11166728 wd:Q1440476 wd:Q2977 wd:Q179700 wd:Q4989906 wd:Q12570 wd:Q39715 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 40)
  %s
  BIND(?si AS ?v)
  %s
  %s
  %s
}""" % (quantity("P2048"), COUNTRY, IMAGE, LABEL)

Q_RIVERS = """# hl:rivers
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  ?item wdt:P31 wd:Q4022 ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 50)
  %s
  BIND(?si / 1000 AS ?v)
  OPTIONAL { ?item wdt:P403 ?subItem . ?subItem rdfs:label ?subLabel . FILTER(LANG(?subLabel) = "ru") %s }
  %s
  %s
}""" % (quantity("P2043"), SUB_EN, IMAGE, LABEL)

# Films: the earliest publication date. No images: P18 of a film is rarely its poster.
Q_FILMS_WORLD = """# hl:films
SELECT ?item ?itemLabel (MIN(YEAR(?date)) AS ?v) (MAX(?sl0) AS ?sl) WHERE {
  ?item wdt:P31 wd:Q11424 ; wikibase:sitelinks ?sl0 ; wdt:P577 ?date .
  FILTER(?sl0 >= 75)
  ?article schema:about ?item ; schema:isPartOf <https://ru.wikipedia.org/> .
  %s
} GROUP BY ?item ?itemLabel""" % LABEL

Q_FILMS_RU = """# hl:films
SELECT ?item ?itemLabel (MIN(YEAR(?date)) AS ?v) (MAX(?sl0) AS ?sl) WHERE {
  VALUES ?country { wd:Q15180 wd:Q159 }
  ?item wdt:P31 wd:Q11424 ; wdt:P495 ?country ; wikibase:sitelinks ?sl0 ; wdt:P577 ?date .
  FILTER(?sl0 >= 18)
  %s
} GROUP BY ?item ?itemLabel""" % LABEL

Q_CITIES_FOUNDED = """# hl:cities_founded
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  %s
  ?item wdt:P31 ?type ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 110)
  %s
  FILTER(?v >= 1)
  %s
  %s
  %s
}""" % (CITY_TYPES, year_of("P571"), COUNTRY, IMAGE, LABEL)

# People by occupation, in small groups so that one slow group does not sink the
# category. Politicians are left out on purpose.
PEOPLE_GROUPS = [
    "wd:Q36180 wd:Q49757 wd:Q6625963",              # writer, poet, novelist
    "wd:Q36834 wd:Q1028181 wd:Q1281618",            # composer, painter, sculptor
    "wd:Q169470 wd:Q170790 wd:Q593644 wd:Q205375",  # physicist, mathematician, chemist, inventor
    "wd:Q11631 wd:Q2526255 wd:Q33999",              # astronaut, film director, actor
    "wd:Q177220 wd:Q937857 wd:Q10873124",           # singer, footballer, chess player
]


def people_query(occupations):
    return """# hl:people_born
SELECT ?item ?itemLabel ?v ?sl ?subLabel ?img WHERE {
  VALUES ?subItem { %s }
  ?item wdt:P106 ?subItem ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 130)
  FILTER NOT EXISTS { ?item wdt:P106 wd:Q82955 }
  %s
  FILTER(?v >= 1200)
  ?subItem rdfs:label ?subLabel . FILTER(LANG(?subLabel) = "ru")
  %s
  %s
  %s
}""" % (occupations, year_of("P569"), SUB_EN, IMAGE, LABEL)


THIS_YEAR = time.gmtime().tm_year

# keep: which value wins when one item comes back with several values
CATEGORIES = [
    {"id": "country_pop", "title": "Население стран", "q": "Население — больше или меньше?",
     "measure": "население", "hi": "Больше", "lo": "Меньше", "fmt": "people",
     "asof": "последние данные Викиданных", "gap": {"mode": "ratio", "min": 1.3, "max": 5},
     "queries": [Q_COUNTRY_POP], "range": (1000, 1600000000), "keep": "max", "round": 0},
    {"id": "country_area", "title": "Площадь стран", "q": "Площадь — больше или меньше?",
     "measure": "площадь", "hi": "Больше", "lo": "Меньше", "fmt": "km2",
     "asof": None, "gap": {"mode": "ratio", "min": 1.2, "max": 5},
     "queries": [Q_COUNTRY_AREA], "range": (1, 17200000), "keep": "max", "round": 0},
    {"id": "city_pop", "title": "Население городов", "q": "Население — больше или меньше?",
     "measure": "население", "hi": "Больше", "lo": "Меньше", "fmt": "people",
     "asof": "в границах города, данные Викиданных", "gap": {"mode": "ratio", "min": 1.5, "max": 6},
     "queries": [Q_CITY_POP], "range": (300000, 40000000), "keep": "max", "round": 0},
    {"id": "mountains", "title": "Высота гор", "q": "Гора — выше или ниже?",
     "measure": "высота", "hi": "Выше", "lo": "Ниже", "fmt": "m",
     "asof": None, "gap": {"mode": "ratio", "min": 1.06, "max": 2.6},
     "queries": [Q_MOUNTAINS], "range": (300, 8900), "keep": "max", "round": 0},
    {"id": "buildings", "title": "Высота сооружений", "q": "Сооружение — выше или ниже?",
     "measure": "высота", "hi": "Выше", "lo": "Ниже", "fmt": "m",
     "asof": None, "gap": {"mode": "ratio", "min": 1.2, "max": 3.2},
     "queries": [Q_BUILDINGS], "range": (20, 1000), "keep": "max", "round": 0},
    {"id": "rivers", "title": "Длина рек", "q": "Река — длиннее или короче?",
     "measure": "длина", "hi": "Длиннее", "lo": "Короче", "fmt": "km",
     "asof": None, "gap": {"mode": "ratio", "min": 1.25, "max": 4},
     "queries": [Q_RIVERS], "range": (50, 7100), "keep": "max", "round": 0, "sub_prefix": "впадает: "},
    {"id": "films", "title": "Кино: год выхода", "q": "Фильм вышел раньше или позже?",
     "measure": "год выхода", "hi": "Позже", "lo": "Раньше", "fmt": "year",
     "asof": None, "gap": {"mode": "abs", "min": 3, "max": 45},
     "queries": [Q_FILMS_WORLD, Q_FILMS_RU], "range": (1895, THIS_YEAR), "keep": "min", "round": 0},
    {"id": "cities_founded", "title": "Города: что старше", "q": "Город основан раньше или позже?",
     "measure": "год основания", "hi": "Позже", "lo": "Раньше", "fmt": "year",
     "asof": "год основания по Викиданным", "gap": {"mode": "abs", "min": 20, "max": 600},
     "queries": [Q_CITIES_FOUNDED], "range": (1, 2000), "keep": "min", "round": 0},
    {"id": "people_born", "title": "Кто родился раньше", "q": "Год рождения — раньше или позже?",
     "measure": "год рождения", "hi": "Позже", "lo": "Раньше", "fmt": "year",
     "asof": None, "gap": {"mode": "abs", "min": 5, "max": 220},
     "queries": [people_query(g) for g in PEOPLE_GROUPS], "range": (1200, THIS_YEAR - 15), "keep": "min", "round": 0},
]

# English texts of each category (BRIEF3), the same words as the game's bundled data-en.js
CATEGORY_EN = {
    "country_pop": ("Population", "Population — higher or lower?", "population", "Higher", "Lower", "latest Wikidata figures"),
    "country_area": ("Country size", "Area — bigger or smaller?", "area", "Bigger", "Smaller", None),
    "city_pop": ("City population", "Population — higher or lower?", "population", "Higher", "Lower", "within city limits, Wikidata figures"),
    "mountains": ("Mountains", "Mountain — higher or lower?", "height", "Higher", "Lower", None),
    "buildings": ("Tall buildings", "Structure — taller or shorter?", "height", "Taller", "Shorter", None),
    "rivers": ("Rivers", "River — longer or shorter?", "length", "Longer", "Shorter", None),
    "films": ("Films: release year", "Did the film come out earlier or later?", "release year", "Later", "Earlier", None),
    "cities_founded": ("Cities: which is older", "Was the city founded earlier or later?", "year founded", "Later", "Earlier", "year founded, per Wikidata"),
    "people_born": ("Who was born first", "Year of birth — earlier or later?", "year of birth", "Later", "Earlier", None),
}
for _spec in CATEGORIES:
    _en = CATEGORY_EN[_spec["id"]]
    for _k, _v in zip(("title_en", "q_en", "measure_en", "hi_en", "lo_en", "asof_en"), _en):
        _spec[_k] = _v
_spec_rivers = [x for x in CATEGORIES if x["id"] == "rivers"][0]
_spec_rivers["sub_prefix_en"] = "flows into: "
# every query also selects the English labels
for _spec in CATEGORIES:
    _spec["queries"] = [q.replace("SELECT ?item ?itemLabel", "SELECT ?item ?itemLabel ?itemEn", 1)
                        .replace("?subLabel ?img WHERE", "?subLabel ?subEn ?img WHERE", 1)
                        .replace("GROUP BY ?item ?itemLabel", "GROUP BY ?item ?itemLabel ?itemEn", 1)
                        for q in _spec["queries"]]

META_KEYS = ("id", "title", "q", "measure", "hi", "lo", "fmt", "asof", "gap",
             "title_en", "q_en", "measure_en", "hi_en", "lo_en", "asof_en")
EN_META = ("title_en", "q_en", "measure_en", "hi_en", "lo_en")
FMTS = ("people", "km2", "m", "km", "year")

_QID = re.compile(r"^Q\d+$")
_CYR = re.compile(u"[А-Яа-яЁё]")
_LATIN_WORD = re.compile(r"[A-Za-z]{4,}")


def good_label(text, max_len=70):
    """A usable Russian label: has Cyrillic (or is a number-like title such as «1+1»),
    is not a bare Q-id, is not mostly Latin, is not absurdly long."""
    if not isinstance(text, str):
        return False
    text = text.strip()
    if not text or len(text) > max_len or _QID.match(text):
        return False
    if _CYR.search(text):
        return True
    return bool(re.search(r"\d", text)) and not _LATIN_WORD.search(text)


def good_label_en(text, max_len=70):
    """A usable English label: Latin letters, no Cyrillic, not a bare Q-id, not absurdly long."""
    if not isinstance(text, str):
        return False
    text = text.strip()
    return (bool(text) and len(text) <= max_len and not _QID.match(text) and not _CYR.search(text)
            and bool(re.search(r"[A-Za-z]", text)))


def en_text(text):
    """Wikidata English labels use straight apostrophes; the game uses the typographic one."""
    return text.strip().replace("'", "’") if isinstance(text, str) else text


def image_url(url):
    """http://commons.wikimedia.org/wiki/Special:FilePath/<file> -> https, 640 px wide bitmap."""
    if not isinstance(url, str) or "Special:FilePath/" not in url:
        return None
    url = re.sub(r"^http://", "https://", url)
    if not url.startswith("https://commons.wikimedia.org/"):
        return None
    return url + ("&" if "?" in url else "?") + "width=640"


def collect(spec, rows):
    """Rows of one category -> clean items, most notable first."""
    lo, hi = spec["range"]
    by_id = {}
    dropped = {"label": 0, "value": 0}
    for row in rows:
        qid, name, v = row.get("item"), row.get("itemLabel"), row.get("v")
        if not isinstance(qid, str) or not _QID.match(qid):
            continue
        if not good_label(name):
            dropped["label"] += 1
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (lo <= v <= hi):
            dropped["value"] += 1
            continue
        v = int(round(v)) if spec["round"] == 0 else round(v, spec["round"])
        sl = row.get("sl")
        sl = int(sl) if isinstance(sl, (int, float)) and not isinstance(sl, bool) else 0
        it = by_id.get(qid)
        if it is None:
            it = by_id[qid] = {"id": qid, "name": name.strip(), "v": v, "_sl": sl}
        else:
            it["v"] = max(it["v"], v) if spec["keep"] == "max" else min(it["v"], v)
            it["_sl"] = max(it["_sl"], sl)
        sub = row.get("subLabel")
        if "sub" not in it and good_label(sub, 40) and sub.strip() != it["name"]:
            it["sub"] = spec.get("sub_prefix", "") + sub.strip()
        name_en = en_text(row.get("itemEn"))
        if "name_en" not in it and good_label_en(name_en):
            it["name_en"] = name_en
        sub_en = en_text(row.get("subEn"))
        if "sub_en" not in it and good_label_en(sub_en, 40) and sub_en != it.get("name_en"):
            it["sub_en"] = spec.get("sub_prefix_en", "") + sub_en
        img = image_url(row.get("img"))
        if "img" not in it and img:
            it["img"] = img
    # the same name twice (two films called «Титаник») would be an unanswerable card: keep the better known one
    by_name = {}
    for it in sorted(by_id.values(), key=lambda x: (-x["_sl"], x["id"])):
        by_name.setdefault(it["name"].lower(), it)
    items = sorted(by_name.values(), key=lambda x: (-x["_sl"], x["id"]))[:MAX_ITEMS]
    # the same English name twice: the less notable item stays Russian-only
    seen_en = set()
    for it in items:
        del it["_sl"]
        if "name_en" in it:
            if it["name_en"].lower() in seen_en:
                del it["name_en"]
                it.pop("sub_en", None)
            else:
                seen_en.add(it["name_en"].lower())
        elif "sub_en" in it:
            del it["sub_en"]
    dropped["english"] = sum(1 for it in items if "name_en" in it)
    return items, dropped


def build(ctx):
    categories = []
    for spec in CATEGORIES:
        rows, failed = [], 0
        for query in spec["queries"]:
            try:
                rows.extend(ctx.sparql(query))
            except Exception as e:                       # one slow query must not sink the pack
                failed += 1
                ctx.log("%s: query failed: %s" % (spec["id"], e))
        items, dropped = collect(spec, rows)
        ctx.log("%s: %d rows -> %d items, %d with English names (no Russian label: %d, out of range: %d, failed queries: %d)"
                % (spec["id"], len(rows), len(items), dropped["english"], dropped["label"], dropped["value"], failed))
        if len(items) < MIN_ITEMS:
            ctx.log("%s: too few items, category left out (the game keeps its bundled one)" % spec["id"])
            continue
        cat = dict((k, spec[k]) for k in META_KEYS)
        cat["items"] = items
        categories.append(cat)
    if len(categories) < MIN_CATEGORIES:
        raise RuntimeError("only %d of %d categories could be built" % (len(categories), len(CATEGORIES)))
    return {"version": VERSION, "built": time.strftime("%Y-%m-%d", time.gmtime()),
            "source": "wikidata", "categories": categories}


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    cats = data.get("categories")
    if not isinstance(cats, list) or len(cats) < MIN_CATEGORIES:
        return ["too few categories"]
    specs = dict((s["id"], s) for s in CATEGORIES)
    seen_cats = set()
    for cat in cats:
        cid = cat.get("id")
        tag = "category %s" % cid
        if cid not in specs:
            problems.append("unknown " + tag)
            continue
        if cid in seen_cats:
            problems.append("duplicate " + tag)
        seen_cats.add(cid)
        for key in ("title", "q", "measure", "hi", "lo"):
            if not isinstance(cat.get(key), str) or not cat[key] or not _CYR.search(cat[key]):
                problems.append("%s: bad %s" % (tag, key))
        for key in EN_META:
            if not good_label_en(cat.get(key), 80):
                problems.append("%s: bad %s" % (tag, key))
        if cat.get("asof_en") is not None and not good_label_en(cat.get("asof_en"), 80):
            problems.append("%s: bad asof_en" % tag)
        if cat.get("fmt") not in FMTS:
            problems.append("%s: unknown fmt %r" % (tag, cat.get("fmt")))
        gap = cat.get("gap") or {}
        if gap.get("mode") not in ("ratio", "abs") or not (0 < (gap.get("min") or 0) < (gap.get("max") or 0)):
            problems.append("%s: bad gap" % tag)
        items = cat.get("items")
        if not isinstance(items, list) or len(items) < MIN_ITEMS:
            problems.append("%s: too few items" % tag)
            continue
        if len(items) > MAX_ITEMS:
            problems.append("%s: too many items (%d)" % (tag, len(items)))
        lo, hi = specs[cid]["range"]
        ids, names, names_en = set(), set(), set()
        for it in items:
            who = "%s: %s (%s)" % (cid, it.get("name"), it.get("id"))
            if not isinstance(it.get("id"), str) or not _QID.match(it["id"]):
                problems.append("bad id: " + who)
            elif it["id"] in ids:
                problems.append("duplicate id: " + who)
            ids.add(it.get("id"))
            if "name" not in it and "name_en" in it:
                pass                                   # English-only row (the game's bundled set only)
            elif not good_label(it.get("name")):
                problems.append("bad or non-Russian label: " + who)
            elif it["name"].lower() in names:
                problems.append("duplicate name: " + who)
            else:
                names.add(it["name"].lower())
            if "name_en" in it:
                if not good_label_en(it["name_en"]):
                    problems.append("bad English label: " + who)
                elif it["name_en"].lower() in names_en:
                    problems.append("duplicate English name: " + who)
                else:
                    names_en.add(it["name_en"].lower())
            if "sub_en" in it and (not good_label_en(it["sub_en"], 60) or "name_en" not in it):
                problems.append("bad sub_en: " + who)
            v = it.get("v")
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not (lo <= v <= hi):
                problems.append("absurd value %r: %s" % (v, who))
            if "sub" in it and not good_label(it["sub"], 60):
                problems.append("bad sub: " + who)
            if "img" in it and not str(it["img"]).startswith("https://commons.wikimedia.org/"):
                problems.append("bad image url: " + who)
            extra = set(it.keys()) - set(("id", "name", "v", "sub", "img", "name_en", "sub_en"))
            if extra:
                problems.append("unexpected fields %s: %s" % (sorted(extra), who))
        # the game needs fair pairs: at least half of the items must have a partner
        if gap.get("mode") in ("ratio", "abs") and not problems:
            vals = sorted(x["v"] for x in items)
            fair = 0
            for a in vals:
                for b in vals:
                    g = (max(a, b) / float(min(a, b))) if gap["mode"] == "ratio" and min(a, b) > 0 else abs(a - b)
                    if a != b and gap["min"] <= g <= gap["max"]:
                        fair += 1
                        break
            if fair * 2 < len(vals):
                problems.append("%s: only %d of %d items have a fair partner" % (tag, fair, len(vals)))
    return problems
