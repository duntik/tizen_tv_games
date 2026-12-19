# -*- coding: utf-8 -*-
"""
Example content pack: countries of the world, in Russian.

Served by the hub at  /packs/countries.json  as

    {"version": 1,
     "items": [{"id": "Q159", "iso": "RU", "name": "Россия", "capital": "Москва",
                "population": 146000000, "area": 17098246,
                "flag": "https://commons.wikimedia.org/wiki/Special:FilePath/Flag%20of%20Russia.svg?width=640"},
               ...]}

Copy this file to start a pack of your own. The whole contract:

    NAME         slug used in the URL: /packs/<NAME>.json   (a-z 0-9 _ -)
    TTL_HOURS    rebuild at most this often
    DESCRIPTION  optional, shown in GET /packs
    build(ctx)   returns a JSON-serialisable object
    validate(d)  optional, returns a list of problems (strings)
    MAX_PROBLEMS optional, how many problems are tolerated (default 0)

Test it without running the server:

    python3 server.py --build-pack countries --out /tmp/countries.json
"""

import re

NAME = "countries"
TTL_HOURS = 24 * 7          # countries do not change often: rebuild weekly
DESCRIPTION = "Страны мира: название, столица, население, площадь, код ISO, флаг (Wikidata)"

# A few rows with a missing capital or area are normal in Wikidata; a build
# with more problems than this is rejected and the previous copy stays.
MAX_PROBLEMS = 10

# wd:Q3624078  = sovereign state
# P297 = ISO 3166-1 alpha-2 code     P36   = capital
# P1082 = population                 P2046 = area (stored in km² for countries)
# P41 = flag image                   P576  = dissolved (to drop former states)
#
# wdt: is the "truthy" prefix: it returns only the best-ranked statement, so
# population is the current figure and not every historical census.
QUERY = """
SELECT ?country ?countryLabel ?iso ?capitalLabel ?population ?area ?flag WHERE {
  ?country wdt:P31 wd:Q3624078 ;
           wdt:P297 ?iso .
  FILTER NOT EXISTS { ?country wdt:P576 ?dissolved }
  OPTIONAL { ?country wdt:P36 ?capital }
  OPTIONAL { ?country wdt:P1082 ?population }
  OPTIONAL { ?country wdt:P2046 ?area }
  OPTIONAL { ?country wdt:P41 ?flag }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ru,en" }
}
ORDER BY ?iso
"""

_QID = re.compile(r"^Q\d+$")


def _flag_url(url):
    """Wikidata returns http://commons.wikimedia.org/wiki/Special:FilePath/<file>.
    Use https and ask for a 640 px wide bitmap: flags are SVG, and an old TV
    browser renders a PNG thumbnail more reliably than a complex SVG."""
    if not url:
        return None
    url = re.sub(r"^http://", "https://", url)
    return url + ("&" if "?" in url else "?") + "width=640"


def build(ctx):
    rows = ctx.sparql(QUERY)
    ctx.log("%d rows from Wikidata" % len(rows))

    # A country with two capitals (or two population statements of equal rank)
    # comes back as several rows: merge them by country id.
    by_id = {}
    for row in rows:
        qid = row.get("country")
        name = row.get("countryLabel")
        iso = row.get("iso")
        if not qid or not name or not iso or _QID.match(name):
            continue                      # no Russian/English label: label == id
        item = by_id.get(qid)
        if item is None:
            item = by_id[qid] = {
                "id": qid, "iso": str(iso).upper(), "name": name,
                "capital": None, "capitals": [],
                "population": None, "area": None, "flag": None,
            }
        capital = row.get("capitalLabel")
        if capital and not _QID.match(capital) and capital not in item["capitals"]:
            item["capitals"].append(capital)
        population = row.get("population")
        if isinstance(population, (int, float)):
            item["population"] = max(item["population"] or 0, int(population))
        area = row.get("area")
        if isinstance(area, (int, float)) and item["area"] is None:
            item["area"] = int(round(area)) if area >= 10 else round(area, 2)
        if item["flag"] is None:
            item["flag"] = _flag_url(row.get("flag"))

    items = []
    for item in by_id.values():
        item["capital"] = item["capitals"][0] if item["capitals"] else None
        if len(item["capitals"]) < 2:
            del item["capitals"]          # keep the list only when it says something
        items.append(item)
    if len(items) < 150:
        # there are about 195 sovereign states; far fewer means a broken query.
        # Raising fails the build: the hub keeps serving the previous copy.
        raise RuntimeError("only %d countries (expected about 195)" % len(items))
    items.sort(key=lambda it: it["name"])
    return {"version": 1, "items": items}


def validate(data):
    problems = []
    items = data.get("items") or []
    seen = set()
    for it in items:
        tag = "%s (%s)" % (it.get("name"), it.get("iso"))
        if not re.match(r"^[A-Z]{2}$", it.get("iso") or ""):
            problems.append("bad ISO code: " + tag)
        if it.get("iso") in seen:
            problems.append("duplicate ISO code: " + tag)
        seen.add(it.get("iso"))
        if not it.get("capital"):
            problems.append("no capital: " + tag)
        if not it.get("population") or it["population"] < 300:
            problems.append("no population: " + tag)
        if not it.get("area") or it["area"] > 20000000:
            problems.append("no or implausible area: " + tag)
        if not it.get("flag"):
            problems.append("no flag: " + tag)
    return problems
