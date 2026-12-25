# -*- coding: utf-8 -*-
"""
Content pack for the TV game «Хронология» (timeline).

Served by the hub at  /packs/timeline_events.json  as

    {"version": 2,
     "categories": [{"id": "cinema", "name": "Кино и мультфильмы"}, ...],
     "items": [{"id": "Q83495", "t": "«Матрица»", "d": "фильм · реж. Лана Вачовски",
                "y": 1999, "c": "cinema", "n": 142}, ...]}

    t  card text. NEVER contains the year (the game asks the player to place it).
    d  optional second line (kind of thing, director, performer ...).
    y  year, 1 .. last year. This pack emits no BC dates (see _year()).
    c  category id, one of CATEGORIES.
    n  number of sitelinks (notability; the game ignores it).
    t_en, d_en  English twins of t / d (BRIEF3), when Wikidata has clean English labels; the game's
       English mode shows only items that have t_en. History of Russia is Russian-only in the game.

The game bundles a hand-checked starter set in exactly this shape and merges
this pack into it, so a category that fails here simply contributes nothing.

Fairness rules applied here (the game re-checks the cheap ones):
  * only statements of the best rank and with at least year precision;
  * an item whose best-rank dates fall in two different years is dropped
    ("single, undisputed year");
  * a label that contains a 4-digit number or its own year is dropped;
  * two cards with the same text are both dropped (ambiguous);
  * tragedies and elections are filtered by keyword (family game);
  * history and space are STRICT (version 2, after the owner's feedback that «Всемирная
    история» was full of obscure pacts and local battles): treaties / pacts / conferences are
    dropped unless allow-listed, battles need many language versions and only the most famous
    few per century survive, the same for «dated events in Russia» and for spacecraft.
    Thresholds, the allow-list and a deny-list live in DEFAULT_CURATION below and can be
    overridden without touching code in  timeline_curation.json  next to this file
    (the hub ignores .json files in packs/, so it is safe there). After editing that file run
    POST /packs/timeline_events/rebuild (the hub only notices edits of the .py file).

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
DESCRIPTION = "Хронология: события, открытия, фильмы, музыка и космос с годом (Wikidata, строгий отбор)"
MAX_PROBLEMS = 0            # build() already drops everything validate() would complain about

import json
import os

# 2: strict history/space selection; the «Спорт» hall was replaced by «Русские реалити»
# (hand-made in the game, this pack adds nothing to it). The game asks for version 2 and
# ignores an old version-1 copy in the hub or in the TV's cache.
VERSION = 2
CATEGORIES = [
    {"id": "russia", "name": "История России"},
    {"id": "world", "name": "Всемирная история"},
    {"id": "science", "name": "Изобретения и открытия"},
    {"id": "cinema", "name": "Кино и мультфильмы"},
    {"id": "music", "name": "Музыка"},
    {"id": "space", "name": "Космос"},
    {"id": "reality", "name": "Русские реалити"},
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


_RU = ('?item rdfs:label ?label . FILTER(LANG(?label) = "ru") '
       'OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }')
_EXTRA_EN = 'OPTIONAL { ?x rdfs:label ?extraEn . FILTER(LANG(?extraEn) = "en") }'


def _extra(prop):
    return ('OPTIONAL { ?item wdt:%s ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru") %s }' % (prop, _EXTRA_EN))


# Each query returns ?item ?label ?date ?links and optionally ?extra / ?kind.
QUERIES = [
    # ---- cinema: feature films and animated films, by publication date (P577)
    {"cat": "cinema", "kind": "film", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra ?extraEn WHERE {
  VALUES ?type { wd:Q11424 wd:Q202866 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 70)
  %s
  %s
  %s
}""" % (_date("P577"), _RU, _extra("P57"))},

    # ---- music: albums and singles (P577) with their performer (P175)
    {"cat": "music", "kind": "album", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra ?extraEn WHERE {
  ?item wdt:P31 wd:Q482994 ; wikibase:sitelinks ?links . FILTER(?links >= 45)
  %s
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "ru") }
  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }
  ?item wdt:P175 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
  OPTIONAL { ?x rdfs:label ?extraEn . FILTER(LANG(?extraEn) = "en") }
}""" % _date("P577")},
    {"cat": "music", "kind": "single", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra ?extraEn WHERE {
  VALUES ?type { wd:Q134556 wd:Q7366 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 40)
  %s
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "ru") }
  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }
  ?item wdt:P175 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
  OPTIONAL { ?x rdfs:label ?extraEn . FILTER(LANG(?extraEn) = "en") }
}""" % _date("P577")},
    # operas by date of first performance (P1191) with the composer (P86)
    {"cat": "music", "kind": "opera", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?extra ?extraEn WHERE {
  ?item wdt:P31 wd:Q1344 ; wikibase:sitelinks ?links . FILTER(?links >= 25)
  %s
  %s
  ?item wdt:P86 ?x . ?x rdfs:label ?extra . FILTER(LANG(?extra) = "ru")
  OPTIONAL { ?x rdfs:label ?extraEn . FILTER(LANG(?extraEn) = "en") }
}""" % (_date("P1191"), _RU)},

    # ---- space: anything with a spacecraft launch date (P619)
    {"cat": "space", "kind": "launch", "query": """
SELECT ?item ?label ?labelEn ?date ?links WHERE {
  %s
  ?item wikibase:sitelinks ?links . FILTER(?links >= 35)
  %s
}""" % (_date("P619"), _RU)},

    # ---- science: time of discovery or invention (P575); ?kind tells elements from the rest
    {"cat": "science", "kind": "discovery", "query": """
SELECT ?item ?label ?labelEn ?date ?links ?kind WHERE {
  %s
  ?item wikibase:sitelinks ?links . FILTER(?links >= 70)
  %s
  OPTIONAL { ?item wdt:P31 ?kind . FILTER(?kind IN (wd:Q11344, wd:Q634, wd:Q2537, wd:Q3863, wd:Q2199)) }
}""" % (_date("P575"), _RU)},

    # ---- world history: battles and treaties by point in time (P585)
    {"cat": "world", "kind": "battle", "query": """
SELECT ?item ?label ?labelEn ?date ?links WHERE {
  ?item wdt:P31 wd:Q178561 ; wikibase:sitelinks ?links . FILTER(?links >= 45)
  %s
  %s
}""" % (_date("P585"), _RU)},
    {"cat": "world", "kind": "treaty", "query": """
SELECT ?item ?label ?labelEn ?date ?links WHERE {
  VALUES ?type { wd:Q131569 wd:Q625298 }
  ?item wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 35)
  %s
  %s
}""" % (_date("P585"), _RU)},

    # ---- Russia: dated events located in Russia or one of its predecessor states
    {"cat": "russia", "kind": "event", "query": """
SELECT ?item ?label ?labelEn ?date ?links WHERE {
  VALUES ?country { wd:Q159 wd:Q34266 wd:Q15180 wd:Q186096 }
  ?item wdt:P17 ?country ; wikibase:sitelinks ?links . FILTER(?links >= 30)
  %s
  %s
}""" % (_date("P585"), _RU)},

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
_SKY = ("Q634", "Q2537", "Q3863", "Q2199")     # planet, moon, asteroid, dwarf planet -> the «Космос» hall

# Words that mark the «пакт такой-то» kind of card: diplomacy, paperwork, meetings. Applied to
# world history and to «dated events in Russia»; allow-listed items pass anyway.
_NICHE = re.compile(
    u"пакт|договор|соглашени|конференц|конгресс|переговор|декларац|меморанд|протокол|конвенц|"
    u"ультиматум|саммит|перемири|\\bуни[яи]\\b|\\bмир\\b|встреча|инцидент|\\bуказ\\b|\\bакт\\b|коммюнике",
    re.I | re.U)

# Strict selection, version 2. Keys of "rules" are "<category>/<query kind>"; space objects found
# by the discovery query are "space/sky". A rule may set:
#   min_links    language versions (Wikidata sitelinks) the item needs; the SPARQL queries fetch
#                with lower thresholds so that the allow-list can rescue an item below this
#   per_century  keep only the N most notable per century (stops one busy century taking over)
#   max          keep at most N for this rule
#   niche_words  drop labels matching _NICHE (treaties, conferences, pacts ...)
#   allow_only   keep nothing except allow-listed items
#   min_links_by_kind / max_by_kind  the same per P31 class (asteroids, chemical elements)
# Reasoning for the numbers (not checked live, see NOTES.md): world-famous battles (Гастингс,
# Ватерлоо, Сталинград, Нормандия) have roughly 80-130 language versions, an ordinary named battle
# 20-50; famous spacecraft (Спутник-1, Восток-1, Вояджер-1, Хаббл) 90-150, a typical satellite
# 30-60; famous moons/planets 100+, a numbered asteroid 40-80.
DEFAULT_CURATION = {
    "rules": {
        "world/battle": {"min_links": 80, "per_century": 3, "max": 30, "niche_words": True},
        "world/treaty": {"allow_only": True},
        "russia/event": {"min_links": 50, "per_century": 6, "max": 60, "niche_words": True},
        "space/launch": {"min_links": 75, "max": 25},
        "space/sky": {"min_links": 80, "max": 30, "min_links_by_kind": {"Q3863": 130}},
        "science/discovery": {"max": 150, "max_by_kind": {"Q11344": 20}},
    },
    # Q-ids or exact Russian labels that are always kept (if the query returns them at all and
    # the card passes the basic text rules); a small hand-picked list of world-famous treaties
    "allow": [u"Версальский мирный договор"],
    # Q-ids or exact Russian labels that are always dropped
    "deny": [],
    # lower-case substrings: a card whose text contains one is dropped
    "deny_words": [u"космос-", u"starlink", u"прогресс м", u"интелсат", u"intelsat", u"глонасс", u"gps"],
}
CURATION_FILE = "timeline_curation.json"


def _norm(s):
    s = (s or u"").lower().replace(u"ё", u"е")
    s = _PAREN.sub(u"", s)
    return re.sub(u"[^a-zа-я0-9]+", u" ", s).strip()


def load_curation(log=None, path=None):
    """DEFAULT_CURATION, with timeline_curation.json (next to this file) laid over it: its lists
    replace the default lists, its rules update the default rules key by key. A broken file is
    logged and ignored, it never breaks the build."""
    cur = json.loads(json.dumps(DEFAULT_CURATION))
    if path is None:
        try:
            path = os.path.join(os.path.dirname(os.path.abspath(__file__)), CURATION_FILE)
        except NameError:
            path = None
    if not path or not os.path.exists(path):
        return cur
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError("not an object")
        for k in ("allow", "deny", "deny_words"):
            if isinstance(data.get(k), list):
                cur[k] = [x for x in data[k] if isinstance(x, str) and x.strip()]
        if isinstance(data.get("rules"), dict):
            for k, v in data["rules"].items():
                if isinstance(v, dict):
                    cur["rules"].setdefault(k, {}).update(v)
                elif v is None:
                    cur["rules"].pop(k, None)
        if log:
            log("curation: %s (%d allowed, %d denied, %d deny words)"
                % (os.path.basename(path), len(cur["allow"]), len(cur["deny"]), len(cur["deny_words"])))
    except (OSError, ValueError) as e:
        if log:
            log("curation file %s ignored: %s" % (path, e))
    return cur


def curate(items, cur, log=None):
    """Apply the strict rules to items carrying the private keys _rule, _label, _kinds.
    Returns the kept items (private keys removed)."""
    allow = set(_norm(x) if not _QID.match(x) else x for x in cur.get("allow", []))
    deny = set(_norm(x) if not _QID.match(x) else x for x in cur.get("deny", []))
    deny_words = [w.lower() for w in cur.get("deny_words", [])]
    rules = cur.get("rules", {})
    kept, groups, stats = [], {}, {}
    for it in items:
        rule_key = it.get("_rule")
        st = stats.setdefault(rule_key, {"in": 0, "out": 0})
        st["in"] += 1
        label = _norm(it.get("_label"))
        text = (it["t"] + u" " + (it.get("d") or u"")).lower()
        if it["id"] in deny or label in deny or any(w in text for w in deny_words):
            continue
        if it["id"] in allow or label in allow:
            kept.append(it)
            st["out"] += 1
            continue
        rule = rules.get(rule_key) or {}
        if rule.get("allow_only"):
            continue
        need = rule.get("min_links", 0)
        for k in it.get("_kinds", ()):
            need = max(need, (rule.get("min_links_by_kind") or {}).get(k, 0))
        if it.get("n", 0) < need:
            continue
        if rule.get("niche_words") and _NICHE.search(it.get("_label") or it["t"]):
            continue
        groups.setdefault(rule_key, []).append(it)
    for rule_key, group in groups.items():
        rule = rules.get(rule_key) or {}
        group.sort(key=lambda it: (-it.get("n", 0), it["id"]))
        out, per_century, per_kind = [], {}, {}
        for it in group:
            if rule.get("per_century"):
                c = (it["y"] - 1) // 100
                if per_century.get(c, 0) >= rule["per_century"]:
                    continue
            capped = False
            for k in it.get("_kinds", ()):
                lim = (rule.get("max_by_kind") or {}).get(k)
                if lim is not None and per_kind.get(k, 0) >= lim:
                    capped = True
            if capped:
                continue
            if rule.get("max") is not None and len(out) >= rule["max"]:
                break
            if rule.get("per_century"):
                per_century[c] = per_century.get(c, 0) + 1
            for k in it.get("_kinds", ()):
                per_kind[k] = per_kind.get(k, 0) + 1
            out.append(it)
        kept.extend(out)
        stats[rule_key]["out"] += len(out)
    if log:
        for k in sorted(stats, key=str):
            log("strict %s: %d -> %d" % (k, stats[k]["in"], stats[k]["out"]))
    for it in kept:
        for k in ("_rule", "_label", "_kinds"):
            it.pop(k, None)
    return kept


_KIND_NAMES = {"Q11344": u"химический элемент", "Q634": u"планета", "Q2537": u"спутник планеты",
               "Q3863": u"астероид", "Q2199": u"карликовая планета"}
_KIND_NAMES_EN = {"Q11344": u"chemical element", "Q634": u"planet", "Q2537": u"moon",
                  "Q3863": u"asteroid", "Q2199": u"dwarf planet"}
_LATIN = re.compile(r"[A-Za-z]")


def _quote_en(s):
    s = s.replace(u"“", u"‘").replace(u"”", u"’").replace(u'"', u"’")
    return u"“%s”" % s


def _card_en(kind, label, extras, kinds):
    """English twin of _card(): -> (t_en, d_en) or None."""
    if not label:
        return None
    extra = sorted(extras)[0] if extras else None
    if kind == "film":
        d = u"film"
        if extra:
            d = u"film · dir. %s" % (u", ".join(sorted(extras)) if len(extras) == 2 else extra)
        return _quote_en(label), d
    if kind in ("album", "single"):
        if not extra or len(extras) > 2:
            return None
        return _quote_en(label), (u"album · %s" if kind == "album" else u"song · %s") % u", ".join(sorted(extras))
    if kind == "opera":
        if not extra or len(extras) > 1:
            return None
        return u"Premiere of the opera %s" % _quote_en(label), u"composer: %s" % extra
    if kind == "launch":
        return u"Launch of %s" % _quote_en(label), u"spacecraft"
    if kind == "discovery":
        names = sorted(_KIND_NAMES_EN[k] for k in kinds if k in _KIND_NAMES_EN)
        if names:
            return _cap(label), u"%s — when was it found?" % names[0]
        return _cap(label), u"when was it found or invented?"
    if kind == "battle":
        return _cap(label), u"battle"
    if kind == "treaty":
        return _cap(label), u"treaty"
    return None                                  # «события в России»: Russian only


def _acceptable_en(t, d, y):
    both = t + u" " + (d or u"")
    if len(t) < 3 or len(t) > MAX_T or (d and len(d) > MAX_D):
        return False
    if _DIGITS4.search(both) or re.search(r"(^|\D)%d(\D|$)" % y, both):
        return False
    return bool(_LATIN.search(both)) and not _CYR.search(both)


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
        return u"Запуск %s" % _quote(label), u"космический аппарат"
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
            e = by_id[qid] = {"label": label, "label_en": None, "years": set(), "bad_date": False, "extras": set(),
                              "extras_en": set(), "kinds": set(), "links": 0}
        le = row.get("labelEn")
        if isinstance(le, str) and _clean(le) and not _QID.match(_clean(le)) and e["label_en"] is None:
            e["label_en"] = _clean(le).replace(u"'", u"’")
        y = _year(row.get("date"))
        if y is None:
            e["bad_date"] = True
        else:
            e["years"].add(y)
        x = row.get("extra")
        if isinstance(x, str) and _clean(x) and not _QID.match(_clean(x)):
            e["extras"].add(_clean(x))
        xe = row.get("extraEn")
        if isinstance(xe, str) and _clean(xe) and not _QID.match(_clean(xe)):
            e["extras_en"].add(_clean(xe).replace(u"'", u"’"))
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
        if _BLOCK.search(label):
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
        kinds = sorted(e["kinds"])
        c, rule = cat, "%s/%s" % (cat, kind)
        if kind == "discovery" and any(k in _SKY for k in kinds):
            c, rule = "space", "space/sky"          # planets, moons, dwarf planets: the «Космос» hall
        it = {"id": qid, "t": t, "y": y, "c": c, "n": e["links"], "_rule": rule, "_label": label, "_kinds": kinds}
        if d:
            it["d"] = d
        label_en = e["label_en"]
        if label_en and not (_PAREN.search(label_en) and re.search(r"\d", _PAREN.search(label_en).group(0))):
            label_en = _PAREN.sub(u"", label_en) or label_en
            # the English second line needs every Russian extra (director, performer) to have an English name too
            card_en = _card_en(kind, label_en, e["extras_en"] if len(e["extras_en"]) == len(e["extras"]) else set(), e["kinds"])
            if card_en and _acceptable_en(card_en[0], card_en[1], y):
                it["t_en"] = card_en[0]
                if card_en[1]:
                    it["d_en"] = card_en[1]
        items.append(it)
    log("%s/%s: %d rows -> %d cards (%d dropped)" % (cat, kind, len(rows), len(items), dropped))
    return items


def build(ctx):
    this_year = time.gmtime().tm_year
    per_cat = dict((c, []) for c in CAT_IDS)
    failed = set()
    cur = load_curation(ctx.log)
    raw = []
    for q in QUERIES:
        try:
            rows = ctx.sparql(q["query"])
        except Exception as e:                      # one slow query must not sink the whole pack
            ctx.log("query %s/%s failed: %s" % (q["cat"], q["kind"], e))
            failed.add(q["cat"])
            if q["kind"] == "discovery":
                failed.add("space")                 # planets and moons come from this query too
            continue
        raw.extend(_rows_to_items(rows, q["cat"], q["kind"], this_year, ctx.log))
    for it in curate(raw, cur, ctx.log):
        per_cat[it["c"]].append(it)

    # a category whose query failed keeps what the previous good build had
    prev = ctx.previous if isinstance(ctx.previous, dict) and ctx.previous.get("version") == VERSION else None
    if prev:
        for cat in failed:
            old = [it for it in prev.get("items", []) if it.get("c") == cat]
            have = set(it["id"] for it in per_cat[cat])
            add = [it for it in old if it.get("id") not in have]
            per_cat[cat].extend(add)
            ctx.log("%s: reused %d cards from the previous build" % (cat, len(add)))

    # same text twice = ambiguous card (two films with one title, a city that hosted twice): drop every copy
    count = {}
    for cat in CAT_IDS:
        for it in per_cat[cat]:
            key = (it["t"].lower(), (it.get("d") or u"").lower())
            count[key] = count.get(key, 0) + 1
    # the same holds for the English texts: the duplicates lose their English twin (they stay Russian cards)
    count_en = {}
    for cat in CAT_IDS:
        for it in per_cat[cat]:
            if "t_en" in it:
                key = (it["t_en"].lower(), (it.get("d_en") or u"").lower())
                count_en[key] = count_en.get(key, 0) + 1
    for cat in CAT_IDS:
        for it in per_cat[cat]:
            if "t_en" in it and count_en[(it["t_en"].lower(), (it.get("d_en") or u"").lower())] > 1:
                it.pop("t_en"); it.pop("d_en", None)
    items, seen = [], set()
    for cat in CAT_IDS:
        good = [it for it in per_cat[cat]
                if count[(it["t"].lower(), (it.get("d") or u"").lower())] == 1 and it["id"] not in seen]
        good.sort(key=lambda it: (-it.get("n", 0), it["id"]))
        good = good[:PER_CATEGORY]
        seen.update(it["id"] for it in good)
        items.extend(good)
        ctx.log("%s: %d cards, %d in English" % (cat, len(good), sum(1 for it in good if "t_en" in it)))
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
        if "t_en" in it or "d_en" in it:
            te, de = it.get("t_en"), it.get("d_en")
            if not isinstance(te, str) or (de is not None and not isinstance(de, str)) or not _acceptable_en(te, de, y):
                problems.append("English text gives the year away, is too long or is not English: " + tag)
            else:
                key = ("en", te.lower(), (de or u"").lower())
                if key in texts:
                    problems.append("duplicate English text: " + tag)
                texts.add(key)
    return problems
