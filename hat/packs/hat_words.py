# -*- coding: utf-8 -*-
"""
Content pack for the TV game «Шляпа»: extra word sets made of proper names, built from Wikidata.

The game ships its own curated dictionary (src/words.js). This pack ADDS sets that a static list
cannot keep fresh and that suit «Крокодил» especially well: film and cartoon titles, countries.
Served by the hub at /packs/hat_words.json in exactly the shape of the bundled data:

    {"version": 1,
     "sets": [{"id": "films", "kind": "pack", "title": "Фильмы",
               "note": "Названия известных советских и российских фильмов",
               "words": ["Бриллиантовая рука", "Ирония судьбы, или С лёгким паром!", ...]}, ...]}

The game keeps its bundled sets and appends pack sets whose id it does not know.

English (BRIEF3, same pack, same version): the pack also carries "sets_en" — the same three set ids with English
labels and English-language choices (world-famous films and animated films rather than Soviet ones). The game in
English reads only "sets_en"; an older game ignores it. Bundled English fallback: src/words-en.js (HAT_WORDS_EN).

NOT YET RUN AGAINST THE REAL SERVICE: the machine this was written on cannot reach
query.wikidata.org. The queries follow the Wikidata model as the author knows it; build() and
validate() are tested against canned rows (tests/test_pack.py). On the home server run once:

    python3 server.py --packs-dir <this folder> --build-pack hat_words --out /tmp/hat_words.json
"""

import re

NAME = "hat_words"
TTL_HOURS = 24 * 14
DESCRIPTION = "«Шляпа»: дополнительные наборы — фильмы, мультфильмы, страны (Wikidata)"
MAX_PROBLEMS = 0
VERSION = 1

# P31 instance of · P495 country of origin · wikibase:sitelinks = number of Wikipedia language editions,
# used as a cheap "how widely known" measure. Q15180 USSR, Q159 Russia.
# Q11424 film · Q202866 animated film · Q581714 animated series · Q3624078 sovereign state · P576 dissolved.
Q_FILMS = """
SELECT ?item ?label ?links WHERE {
  VALUES ?country { wd:Q15180 wd:Q159 }
  ?item wdt:P31 wd:Q11424 ;
        wdt:P495 ?country ;
        wikibase:sitelinks ?links ;
        rdfs:label ?label .
  FILTER(LANG(?label) = "ru")
  FILTER(?links >= 18)
}
ORDER BY DESC(?links)
LIMIT 500
"""

Q_CARTOONS = """
SELECT ?item ?label ?links WHERE {
  VALUES ?country { wd:Q15180 wd:Q159 }
  VALUES ?kind { wd:Q202866 wd:Q581714 }
  ?item wdt:P31 ?kind ;
        wdt:P495 ?country ;
        wikibase:sitelinks ?links ;
        rdfs:label ?label .
  FILTER(LANG(?label) = "ru")
  FILTER(?links >= 6)
}
ORDER BY DESC(?links)
LIMIT 400
"""

Q_COUNTRIES = """
SELECT ?item ?label ?links WHERE {
  ?item wdt:P31 wd:Q3624078 ;
        wikibase:sitelinks ?links ;
        rdfs:label ?label .
  FILTER NOT EXISTS { ?item wdt:P576 ?dissolved }
  FILTER(LANG(?label) = "ru")
}
ORDER BY DESC(?links)
"""

# English: world-famous films / animated films, English labels. Higher sitelink thresholds: the pool is worldwide.
Q_FILMS_EN = """
SELECT ?item ?label ?links WHERE {
  ?item wdt:P31 wd:Q11424 ;
        wikibase:sitelinks ?links ;
        rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  FILTER(?links >= 70)
}
ORDER BY DESC(?links)
LIMIT 600
"""

Q_CARTOONS_EN = """
SELECT ?item ?label ?links WHERE {
  VALUES ?kind { wd:Q202866 wd:Q581714 }
  ?item wdt:P31 ?kind ;
        wikibase:sitelinks ?links ;
        rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  FILTER(?links >= 35)
}
ORDER BY DESC(?links)
LIMIT 400
"""

Q_COUNTRIES_EN = Q_COUNTRIES.replace('LANG(?label) = "ru"', 'LANG(?label) = "en"')

SETS = [
    # id, title, note, query, at most N words, at least N words
    ("films", "Фильмы", "Названия известных советских и российских фильмов", Q_FILMS, 220, 60),
    ("cartoons", "Мультфильмы", "Советские и российские мультфильмы и мультсериалы", Q_CARTOONS, 160, 40),
    ("countries", "Страны", "Государства мира", Q_COUNTRIES, 200, 150),
]
SETS_EN = [
    ("films", "Films", "Famous films from around the world", Q_FILMS_EN, 220, 60),
    ("cartoons", "Cartoons", "Animated films and series", Q_CARTOONS_EN, 160, 40),
    ("countries", "Countries", "Countries of the world", Q_COUNTRIES_EN, 200, 150),
]

_QID = re.compile(r"^Q\d+$")
_OK = re.compile(r"^[А-ЯЁа-яё0-9][А-ЯЁа-яё0-9 ,.!?:«»\-–—']*$")
_LETTER = re.compile(r"[А-ЯЁа-яё]")
# a family evening: titles containing these stems are left out
_BLOCK = ("убий", "секс", "смерт", "труп", "шлюх", "проститут", "нарко", "насил", "казн", "эрот", "порно")
MAX_LEN = 30


def clean(label):
    """A usable Russian title, or None."""
    if not isinstance(label, str):
        return None
    s = re.sub(r"\s+", " ", label).strip()
    s = re.sub(r"\s*\([^)]*\)$", "", s)          # «Вий (фильм, 1967)» -> «Вий»
    if len(s) < 2 or len(s) > MAX_LEN or _QID.match(s):
        return None
    if not _OK.match(s) or len(_LETTER.findall(s)) < 2:
        return None                              # Latin letters, odd symbols, numbers only
    low = s.lower()
    if any(b in low for b in _BLOCK):
        return None
    return s[0].upper() + s[1:]


_OK_EN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ,.!?:&'’\-–—]*$")
_LETTER_EN = re.compile(r"[A-Za-z]")
_BLOCK_EN = ("kill", "murder", "sex", "death", "dead", "blood", "porn", "drug", "nude", "naked", "slave", "nazi", "devil", "hell")


def clean_en(label):
    """A usable English title, or None."""
    if not isinstance(label, str):
        return None
    s = re.sub(r"\s+", " ", label).strip()
    s = re.sub(r"\s*\([^)]*\)$", "", s)          # "Up (2009 film)" -> "Up"
    if len(s) < 2 or len(s) > MAX_LEN or _QID.match(s):
        return None
    if not _OK_EN.match(s) or len(_LETTER_EN.findall(s)) < 2:
        return None
    low = s.lower()
    if any(b in low for b in _BLOCK_EN):
        return None
    return s[0].upper() + s[1:]


def build_set(rows, limit, cleaner=None):
    cleaner = cleaner or clean
    seen, words = set(), []
    rows = sorted(rows, key=lambda r: -(r.get("links") or 0) if isinstance(r.get("links"), (int, float)) else 0)
    for r in rows:
        w = cleaner(r.get("label"))
        if not w:
            continue
        key = w.lower().replace("ё", "е")
        if key in seen:
            continue
        seen.add(key)
        words.append(w)
        if len(words) >= limit:
            break
    return words


def build(ctx):
    sets = []
    for sid, title, note, query, limit, _least in SETS:
        rows = ctx.sparql(query)
        words = build_set(rows, limit)
        ctx.log("%s: %d rows -> %d words" % (sid, len(rows), len(words)))
        sets.append({"id": sid, "kind": "pack", "title": title, "note": note, "words": words})
    sets_en = []
    for sid, title, note, query, limit, _least in SETS_EN:
        rows = ctx.sparql(query)
        words = build_set(rows, limit, clean_en)
        ctx.log("%s (en): %d rows -> %d words" % (sid, len(rows), len(words)))
        sets_en.append({"id": sid, "kind": "pack", "title": title, "note": note, "words": words})
    return {"version": VERSION, "sets": sets, "sets_en": sets_en}


def _check_sets(sets, spec, cleaner, letter, tag):
    problems = []
    if not isinstance(sets, list) or len(sets) != len(spec):
        return ["%sexpected %d sets" % (tag, len(spec))]
    least = dict((x[0], x[5]) for x in spec)
    ids = set()
    for s in sets:
        sid = s.get("id") if isinstance(s, dict) else None
        if sid not in least or sid in ids:
            problems.append("%sunknown or repeated set id: %r" % (tag, sid))
            continue
        ids.add(sid)
        if not s.get("title") or not letter.search(str(s.get("title"))):
            problems.append("%s%s: no title in the right script" % (tag, sid))
        words = s.get("words")
        if not isinstance(words, list):
            problems.append("%s%s: words is not a list" % (tag, sid))
            continue
        if len(words) < least[sid]:
            problems.append("%s%s: only %d words, need %d (query changed or empty?)" % (tag, sid, len(words), least[sid]))
        seen = set()
        for w in words:
            if cleaner(w) != w:
                problems.append("%s%s: junk word %r" % (tag, sid, w))
            elif w.lower().replace("ё", "е") in seen:
                problems.append("%s%s: duplicate %r" % (tag, sid, w))
            seen.add(w.lower().replace("ё", "е") if isinstance(w, str) else w)
    return problems


def validate(data):
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version or shape"]
    problems = _check_sets(data.get("sets"), SETS, clean, _LETTER, "")
    problems += _check_sets(data.get("sets_en"), SETS_EN, clean_en, _LETTER_EN, "en: ")
    return problems[:50]
