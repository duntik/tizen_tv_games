# -*- coding: utf-8 -*-
"""
Content pack for the TV game «Хронология» (timeline).

Served by the hub at  /packs/timeline_events.json  as

    {"version": 1,
     "categories": [{"id": "cinema", "name": "Кино и мультфильмы"}, ...],
     "items": [{"id": "Q83495", "t": "«Матрица»", "d": "фильм · реж. Лана Вачовски",
                "y": 1999, "c": "cinema", "n": 142}, ...]}

    t  card text. NEVER contains the year (the game asks the player to place it).
    d  optional second line (kind of thing, director, performer ...).
    y  year, 1 .. last year. This pack emits no BC dates (see _year()).
    c  category id, one of CATEGORIES.
    n  number of sitelinks (notability; the game ignores it).

The game bundles a hand-checked starter set in exactly this shape and merges
this pack into it, so a category that fails here simply contributes nothing.

Fairness rules applied here (the game re-checks the cheap ones):
  * only statements of the best rank and with at least year precision;
  * an item whose best-rank dates fall in two different years is dropped
    ("single, undisputed year");
  * a label that contains a 4-digit number or its own year is dropped;
  * two cards with the same text are both dropped (ambiguous);
  * tragedies and elections are filtered by keyword (family game).

NOT EXECUTED AGAINST THE REAL SERVICE: the machine this was written on cannot
reach query.wikidata.org. The queries are written from knowledge of the
Wikidata model; run

    python3 server.py --packs-dir <this folder> --build-pack timeline_events --out /tmp/t.json

on the home server once and read the summary before relying on it. Every
category is fetched separately and a failing category is skipped (or taken
from the previous good build), so one slow query cannot break the pack.
"""

import re
import time

NAME = "timeline_events"
TTL_HOURS = 24 * 14
DESCRIPTION = "Хронология: события, открытия, фильмы, музыка, космос и спорт с годом (Wikidata)"
MAX_PROBLEMS = 0            # build() already drops everything validate() would complain about

VERSION = 1
CATEGORIES = [
    {"id": "russia", "name": "История России"},
    {"id": "world", "name": "Всемирная история"},
    {"id": "science", "name": "Изобретения и открытия"},
    {"id": "cinema", "name": "Кино и мультфильмы"},
    {"id": "music", "name": "Музыка"},
    {"id": "space", "name": "Космос"},
    {"id": "sport", "name": "Спорт"},
]
CAT_IDS = [c["id"] for c in CATEGORIES]
PER_CATEGORY = 300          # most notable N per category
MIN_TOTAL = 150             # fewer items than this = broken build
MAX_T = 70
MAX_D = 60

# Best-rank date with at least year precision (9 = year, 10 = month, 11 = day).
# p:/psv: instead of wdt: because wdt: hides the precision: "20th century" would
# arrive as 1901-01-01.
def _date(prop):
    return ("?item p:%s ?st . ?st a wikibase:BestRank ; psv:%s ?dv . "
            "?dv wikibase:timeValue ?date ; wikibase:timePrecision ?prec . FILTER(?prec >= 9)" % (prop, prop))


def _date_any(a, b):
    """Start time (P580) or point in time (P585): multi-day events use either."""
    return ("?item (p:%s|p:%s) ?st . ?st a wikibase:BestRank ; (psv:%s|psv:%s) ?dv . "
            "?dv wikibase:timeValue ?date ; wikibase:timePrecision ?prec . FILTER(?prec >= 9)" % (a, b, a, b))


_RU = '?item rdfs:label ?label . FILTER(LANG(?label) = "ru")'


def _extra(prop):
    return ('OPTIONAL { ?item wdt:%s ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru") }' % prop)


# Each query returns ?item ?label ?date ?links and optionally ?extra / ?kind.
QUERIES = [
    # ---- cinema: feature films and animated films, by publication date (P577)
    {"cat": "cinema", "kind": "film", "query": """
SELECT ?item ?label ?date ?links ?extra WHERE {
  VALUES ?type { wd:Q11424 wd:Q202866 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 70)
  %s
  %s
  %s
}""" % (_date("P577"), _RU, _extra("P57"))},

    # ---- music: albums and singles (P577) with their performer (P175)
    {"cat": "music", "kind": "album", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra WHERE {
  ?item wdt:P31 wd:Q482994 ; wikibase:sitelinks ?links . FILTER(?links >= 45)
  %s
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "ru") }
  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }
  ?item wdt:P175 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % _date("P577")},
    {"cat": "music", "kind": "single", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra WHERE {
  VALUES ?type { wd:Q134556 wd:Q7366 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 40)
  %s
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "ru") }
  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }
  ?item wdt:P175 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % _date("P577")},
    # operas by date of first performance (P1191) with the composer (P86)
    {"cat": "music", "kind": "opera", "query": """
SELECT ?item ?label ?date ?links ?extra WHERE {
  ?item wdt:P31 wd:Q1344 ; wikibase:sitelinks ?links . FILTER(?links >= 25)
  %s
  %s
  ?item wdt:P86 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % (_date("P1191"), _RU)},

    # ---- space: anything with a spacecraft launch date (P619)
    {"cat": "space", "kind": "launch", "query": """
SELECT ?item ?label ?date ?links WHERE {
  %s
  ?item wikibase:sitelinks ?links . FILTER(?links >= 35)
  %s
}""" % (_date("P619"), _RU)},

    # ---- science: time of discovery or invention (P575); ?kind tells elements from the rest
    {"cat": "science", "kind": "discovery", "query": """
SELECT ?item ?label ?date ?links ?kind WHERE {
  %s
  ?item wikibase:sitelinks ?links . FILTER(?links >= 70)
  %s
  OPTIONAL { ?item wdt:P31 ?kind . FILTER(?kind IN (wd:Q11344, wd:Q634, wd:Q2537, wd:Q3863, wd:Q2199)) }
}""" % (_date("P575"), _RU)},

    # ---- world history: battles and treaties by point in time (P585)
    {"cat": "world", "kind": "battle", "query": """
SELECT ?item ?label ?date ?links WHERE {
  ?item wdt:P31 wd:Q178561 ; wikibase:sitelinks ?links . FILTER(?links >= 45)
  %s
  %s
}""" % (_date("P585"), _RU)},
    {"cat": "world", "kind": "treaty", "query": """
SELECT ?item ?label ?date ?links WHERE {
  VALUES ?type { wd:Q131569 wd:Q625298 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 35)
  %s
  %s
}""" % (_date("P585"), _RU)},

    # ---- Russia: dated events located in Russia or one of its predecessor states
    {"cat": "russia", "kind": "event", "query": """
SELECT ?item ?label ?date ?links WHERE {
  VALUES ?country { wd:Q159 wd:Q34266 wd:Q15180 wd:Q186096 }
  ?item wdt:P17 ?country ; wikibase:sitelinks ?links . FILTER(?links >= 30)
  %s
  %s
}""" % (_date("P585"), _RU)},

    # ---- sport: Olympic Games (text is built from the host city, P276) and FIFA World Cups (host country, P17)
    {"cat": "sport", "kind": "olympics_summer", "query": """
SELECT ?item ?label ?date ?links ?extra WHERE {
  ?item wdt:P31 wd:Q159821 ; wikibase:sitelinks ?links . FILTER(?links >= 60)
  %s
  %s
  ?item wdt:P276 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % (_date_any("P580", "P585"), _RU)},
    {"cat": "sport", "kind": "olympics_winter", "query": """
SELECT ?item ?label ?date ?links ?extra WHERE {
  ?item wdt:P31 wd:Q82414 ; wikibase:sitelinks ?links . FILTER(?links >= 60)
  %s
  %s
  ?item wdt:P276 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % (_date_any("P580", "P585"), _RU)},
    {"cat": "sport", "kind": "worldcup", "query": """
SELECT ?item ?label ?date ?links ?extra WHERE {
  ?item wdt:P31 wd:Q19317 ; wikibase:sitelinks ?links . FILTER(?links >= 60)
  %s
  %s
  ?item wdt:P17 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
}""" % (_date_any("P580", "P585"), _RU)},
]

_QID = re.compile(r"^Q\d+$")
_CYR = re.compile(u"[А-Яа-яЁё]")
_DIGITS4 = re.compile(r"\d{4}")
_PAREN = re.compile(r"\s*\([^)]*\)\s*$")
# family game: no tragedies, no elections; these words in a label drop the card
_BLOCK = re.compile(
    u"теракт|террорист|катастроф|крушени|убийств|расстрел|резня|геноцид|погром|взрыв|казнь|"
    u"захват заложник|массов|выборы|референдум|голосовани|чемпионат|первенство|сезон|кубок|"
    u"турнир|список|перепись|землетрясени|наводнени|пожар|эпидеми|пандеми|голод",
    re.I | re.U)
_KIND_NAMES = {"Q11344": u"химический элемент", "Q634": u"планета", "Q2537": u"спутник планеты",
               "Q3863": u"астероид", "Q2199": u"карликовая планета"}


def _year(date):
    """'1961-04-12T00:00:00Z' -> 1961. BC and year-0 dates return None: the RDF
    export uses astronomical year numbering (0000 = 1 BC), which is too easy to
    get off by one without a live check, so this pack leaves antiquity to the
    game's hand-checked set."""
    if not isinstance(date, str):
        return None
    m = re.match(r"^(-?)(\d{1,6})-\d\d-\d\d", date)
    if not m or m.group(1):
        return None
    y = int(m.group(2))
    return y if y >= 1 else None


def _clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def _cap(s):
    return s[:1].upper() + s[1:] if s else s


def _quote(s):
    s = s.replace(u"«", u"„").replace(u"»", u"“")
    return u"«%s»" % s


def _card(kind, label, extras, kinds):
    """-> (t, d) or None."""
    extra = sorted(extras)[0] if extras else None
    if kind == "film":
        d = u"фильм"
        if extra:
            d = u"фильм · реж. %s" % extra
            if len(extras) == 2:
                d = u"фильм · реж. %s" % u", ".join(sorted(extras))
        return _quote(label), d
    if kind in ("album", "single"):
        if not extra or len(extras) > 2:
            return None
        return _quote(label), (u"альбом · %s" if kind == "album" else u"песня · %s") % u", ".join(sorted(extras))
    if kind == "opera":
        if not extra or len(extras) > 1:
            return None
        return u"Премьера оперы %s" % _quote(label), u"композитор — %s" % extra
    if kind == "launch":
        return u"Запуск: %s" % label, u"космический аппарат"
    if kind == "discovery":
        names = sorted(_KIND_NAMES[k] for k in kinds if k in _KIND_NAMES)
        if names:
            return _cap(label), u"%s — когда открыли?" % names[0]
        return _cap(label), u"когда открыли или изобрели?"
    if kind == "battle":
        return _cap(label), u"сражение"
    if kind == "treaty":
        return _cap(label), u"договор"
    if kind == "event":
        return _cap(label), None
    if kind in ("olympics_summer", "olympics_winter"):
        if not extra or len(extras) > 1:
            return None
        return (u"Летние Олимпийские игры" if kind == "olympics_summer" else u"Зимние Олимпийские игры"), u"город — %s" % extra
    if kind == "worldcup":
        if not extra or len(extras) > 1:        # two host countries: skip
            return None
        return u"Чемпионат мира по футболу", u"страна-хозяйка — %s" % extra
    return None


def _acceptable(t, d, y):
    both = t + u" " + (d or u"")
    if len(t) < 3 or len(t) > MAX_T or (d and len(d) > MAX_D):
        return False
    if _DIGITS4.search(both):
        return False
    if re.search(r"(^|\D)%d(\D|$)" % y, both):
        return False
    if not _CYR.search(both):
        return False
    return True


def _rows_to_items(rows, cat, kind, this_year, log):
    by_id = {}
    for row in rows:
        qid = row.get("item")
        if not isinstance(qid, str) or not _QID.match(qid):
            continue
        label = row.get("label") or row.get("labelEn")
        if not isinstance(label, str):
            continue
        label = _clean(label)
        if not label or _QID.match(label):
            continue
        e = by_id.get(qid)
        if e is None:
            e = by_id[qid] = {"label": label, "years": set(), "bad_date": False, "extras": set(), "kinds": set(), "links": 0}
        y = _year(row.get("date"))
        if y is None:
            e["bad_date"] = True
        else:
            e["years"].add(y)
        x = row.get("extra")
        if isinstance(x, str) and _clean(x) and not _QID.match(_clean(x)):
            e["extras"].add(_clean(x))
        k = row.get("kind")
        if isinstance(k, str):
            e["kinds"].add(k)
        n = row.get("links")
        if isinstance(n, (int, float)):
            e["links"] = max(e["links"], int(n))

    items, dropped = [], 0
    for qid, e in by_id.items():
        # one undisputed year, not in the future, not this year (dates of the running year still change)
        if e["bad_date"] or len(e["years"]) != 1:
            dropped += 1
            continue
        y = next(iter(e["years"]))
        if y >= this_year:
            dropped += 1
            continue
        paren = _PAREN.search(e["label"])
        if paren and re.search(r"\d", paren.group(0)):
            dropped += 1                           # "Битва при Пуатье (1356)": the name alone is ambiguous
            continue
        label = _PAREN.sub(u"", e["label"]) or e["label"]
        if kind in ("olympics_summer", "olympics_winter", "worldcup"):
            label = u"-"                           # the text is built from the host, not from the label
        elif _BLOCK.search(label):
            dropped += 1
            continue
        card = _card(kind, label, e["extras"], e["kinds"])
        if not card:
            dropped += 1
            continue
        t, d = card
        if not _acceptable(t, d, y):
            dropped += 1
            continue
        it = {"id": qid, "t": t, "y": y, "c": cat, "n": e["links"]}
        if d:
            it["d"] = d
        items.append(it)
    log("%s/%s: %d rows -> %d cards (%d dropped)" % (cat, kind, len(rows), len(items), dropped))
    return items


def build(ctx):
    this_year = time.gmtime().tm_year
    per_cat = dict((c, []) for c in CAT_IDS)
    failed = set()
    for q in QUERIES:
        try:
            rows = ctx.sparql(q["query"])
        except Exception as e:                      # one slow query must not sink the whole pack
            ctx.log("query %s/%s failed: %s" % (q["cat"], q["kind"], e))
            failed.add(q["cat"])
            continue
        per_cat[q["cat"]].extend(_rows_to_items(rows, q["cat"], q["kind"], this_year, ctx.log))

    # a category whose query failed keeps what the previous good build had
    prev = ctx.previous if isinstance(ctx.previous, dict) and ctx.previous.get("version") == VERSION else None
    if prev:
        for cat in failed:
            old = [it for it in prev.get("items", []) if it.get("c") == cat]
            have = set(it["id"] for it in per_cat[cat])
            per_cat[cat].extend(it for it in old if it.get("id") not in have)
            ctx.log("%s: reused %d cards from the previous build" % (cat, len(old)))

    # same text twice = ambiguous card (two films with one title, a city that hosted twice): drop every copy
    count = {}
    for cat in CAT_IDS:
        for it in per_cat[cat]:
            key = (it["t"].lower(), (it.get("d") or u"").lower())
            count[key] = count.get(key, 0) + 1
    items, seen = [], set()
    for cat in CAT_IDS:
        good = [it for it in per_cat[cat]
                if count[(it["t"].lower(), (it.get("d") or u"").lower())] == 1 and it["id"] not in seen]
        good.sort(key=lambda it: (-it.get("n", 0), it["id"]))
        good = good[:PER_CATEGORY]
        seen.update(it["id"] for it in good)
        items.extend(good)
        ctx.log("%s: %d cards" % (cat, len(good)))
    if len(items) < MIN_TOTAL:
        raise RuntimeError("only %d cards (expected at least %d): the queries are broken or the service is down"
                           % (len(items), MIN_TOTAL))
    return {"version": VERSION, "categories": CATEGORIES, "items": items}


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    cats = data.get("categories")
    if not isinstance(cats, list) or [c.get("id") for c in cats if isinstance(c, dict)] != CAT_IDS:
        problems.append("categories differ from the fixed list")
    items = data.get("items")
    if not isinstance(items, list) or len(items) < MIN_TOTAL:
        return problems + ["too few items: %s" % (len(items) if isinstance(items, list) else "none")]
    this_year = time.gmtime().tm_year
    ids, texts = set(), set()
    for it in items:
        if not isinstance(it, dict):
            problems.append("item is not an object")
            continue
        tag = "%s %r" % (it.get("id"), it.get("t"))
        t, d, y = it.get("t"), it.get("d"), it.get("y")
        if not isinstance(it.get("id"), str) or not it.get("id"):
            problems.append("no id: " + tag)
        elif it["id"] in ids:
            problems.append("duplicate id: " + tag)
        ids.add(it.get("id"))
        if not isinstance(t, str) or not t.strip() or _QID.match(t):
            problems.append("no label: " + tag)
            continue
        if d is not None and not isinstance(d, str):
            problems.append("bad second line: " + tag)
            continue
        if isinstance(y, bool) or not isinstance(y, int) or y < 1 or y >= this_year + 1:
            problems.append("absurd year %r: %s" % (y, tag))
            continue
        if it.get("c") not in CAT_IDS:
            problems.append("unknown category %r: %s" % (it.get("c"), tag))
        if not _acceptable(t, d, y):
            problems.append("text gives the year away, is too long or has no Russian: " + tag)
        key = (t.lower(), (d or u"").lower())
        if key in texts:
            problems.append("duplicate text: " + tag)
        texts.add(key)
    return problems
