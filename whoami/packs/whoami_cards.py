"""Content pack `whoami_cards` for «Кто я?» — extra cards from Wikidata.

Adds one set, «Знаменитости+»: very well-known people of the past (died before 2000) whose occupation is cultural
or scientific (writer, poet, composer, painter, scientist, explorer, astronaut, actor, athlete), ranked by the number
of Wikipedia sitelinks. Office holders and politicians are excluded on purpose (family game, nothing political).

Shape (version 1) — identical to WHOAMI_CARDS bundled with the game:
    {"version": 1, "sets": [{"id", "title", "about", "kind", "cards": [{"t", "h"?, "s"?, "c"?}]}]}
The game keeps its bundled sets and appends pack sets with unknown ids (≥ 20 cards).

NOTE: the SPARQL query was written from knowledge of the Wikidata model and has not been run against the real
service (query.wikidata.org is blocked from the build machine). Run once on the home server:
    python3 server.py --packs-dir <whoami/packs> --build-pack whoami_cards --out /tmp/whoami_cards.json
"""
import re

NAME = "whoami_cards"
TTL_HOURS = 24 * 30
DESCRIPTION = "«Кто я?»: знаменитости прошлого из Википедии"
MAX_PROBLEMS = 3

OCCUPATIONS = {
    "Q36180": "писатель", "Q49757": "поэт", "Q36834": "композитор", "Q1028181": "художник", "Q901": "учёный",
    "Q11631": "космонавт", "Q11900058": "путешественник", "Q33999": "актёр", "Q2066131": "спортсмен",
}
MIN_LINKS = 110
MAX_CARDS = 160

QUERY = """
SELECT ?p ?pLabel ?occ ?links WHERE {
  VALUES ?occ { %s }
  ?p wdt:P31 wd:Q5 ;
     wdt:P106 ?occ ;
     wdt:P570 ?died ;
     wikibase:sitelinks ?links .
  FILTER(?links >= %d)
  FILTER(YEAR(?died) < 2000)
  FILTER NOT EXISTS { ?p wdt:P106 wd:Q82955 }
  FILTER NOT EXISTS { ?p wdt:P39 ?office }
  ?p rdfs:label ?pLabel . FILTER(LANG(?pLabel) = "ru")
}
""" % (" ".join("wd:" + q for q in OCCUPATIONS), MIN_LINKS)

CYR = re.compile(r"^[А-ЯЁ][А-Яа-яЁё\-’' .]+$")


def clean(label):
    label = re.sub(r"\s*\(.*?\)\s*", " ", label or "").strip()
    return re.sub(r"\s+", " ", label)


def build(ctx):
    rows = ctx.sparql(QUERY)
    ctx.log("%d rows from Wikidata" % len(rows))
    best = {}
    for r in rows:
        name = clean(r.get("pLabel"))
        if not name or not CYR.match(name) or len(name) > 34 or re.match(r"^Q\d+$", name):
            continue
        occ = OCCUPATIONS.get(r.get("occ"))
        if not occ:
            continue
        links = int(r.get("links") or 0)
        cur = best.get(r["p"])
        if not cur or links > cur["links"]:
            best[r["p"]] = {"name": name, "occ": occ, "links": links}
        elif cur and occ not in cur["occ"].split(", ") and len(cur["occ"]) < 30:
            cur["occ"] += ", " + occ
    ranked = sorted(best.values(), key=lambda x: (-x["links"], x["name"]))
    cards, seen = [], set()
    for x in ranked:
        key = x["name"].lower()
        if key in seen:
            continue
        seen.add(key)
        cards.append({"t": x["name"], "h": "по профессии — " + x["occ"]})
        if len(cards) >= MAX_CARDS:
            break
    return {"version": 1, "sets": [{"id": "wd_famous", "title": "Знаменитости+", "about": "Ты — знаменитый человек прошлого",
                                     "kind": "pack", "cards": cards}]}


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("sets"), list) or not data["sets"]:
        return ["wrong shape or version"]
    for s in data["sets"]:
        cards = s.get("cards") or []
        if not s.get("id") or not s.get("title"):
            problems.append("set without id/title")
        if len(cards) < 40:
            problems.append("set %s: only %d cards" % (s.get("id"), len(cards)))
        seen = set()
        for c in cards:
            t = c.get("t") if isinstance(c, dict) else None
            if not t or not CYR.match(t) or len(t) > 34:
                problems.append("bad card: %r" % (t,))
                continue
            if t.lower() in seen:
                problems.append("duplicate: %s" % t)
            seen.add(t.lower())
    return problems
