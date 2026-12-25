# -*- coding: utf-8 -*-
"""
Content pack "countries": the 193 UN member states, in Russian, from Wikidata.

Built for the game «Гео» and kept a superset of the hub's example pack
(packs/example_countries.py), so a game written against the example keeps
working. It REPLACES the example: two files with the same NAME cannot be
loaded together, so remove example_countries.py from packs/ when you install
this one.

Served at /packs/countries.json as

    {"version": 1,
     "scope": "un-members",
     "items": [
       {"iso": "KZ",                      # ISO 3166-1 alpha-2, the key
        "id": "Q232",                     # Wikidata id
        "name": "Казахстан",              # short Russian name
        "capital": "Астана",              # the capital to quiz on, or null
        "capitals": ["Астана", ...],      # only when there is more than one name
                                          #   that must never be offered as a wrong answer
        "name_en": "Kazakhstan",          # English twins of name / capital / capitals (BRIEF3);
        "capital_en": "Astana",           #   absent when Wikidata has no usable English label,
        "capitals_en": ["Astana", ...],   #   the game then keeps its bundled English text
        "capitalUnclear": true,           # only when true: do not quiz on the capital
        "region": "asia",                 # europe | asia | africa | america | oceania (UN M49)
        "population": 20000000,
        "area": 2724900,                  # km², may be null
        "flag": "https://commons.wikimedia.org/wiki/Special:FilePath/...?width=640"},
       ...]}

Required in every item: iso, name, region, population. Everything else may be
absent or null and games must cope. English fields are optional and additive:
a game that does not know them is not affected.

What is live and what is not
  live from Wikidata: name, capital(s), population, area, flag, id
  fixed in this file: the list of UN member states and their region (a
      reference list that changes about once a decade), a short list of display
      names where the Wikidata label is the long formal name or a variant the
      games do not use, and the choice of the capital to quiz on for the few
      countries that have several.

NOT YET RUN AGAINST THE REAL SERVICE: the machine this was written on cannot
reach query.wikidata.org. The builder and validate() are tested against canned
SPARQL JSON (tests/test_pack.py). Run once on the home server and read the
summary:

    python3 server.py --packs-dir <dir with this file> --build-pack countries --out /tmp/countries.json
"""

import re

NAME = "countries"
TTL_HOURS = 24 * 7
DESCRIPTION = "Государства — члены ООН: название, столица (ru + en), регион, население, площадь, флаг (Wikidata)"
MAX_PROBLEMS = 6

VERSION = 1

# --------------------------------------------------------------------------
# Reference list: UN member states (193) -> region by the UN M49 geoscheme.
# --------------------------------------------------------------------------
_REGIONS = {
    "europe": "AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO "
              "PL PT RO RU SM RS SK SI ES SE CH UA GB",
    "asia": "AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK "
            "PH QA SA SG KR LK SY TJ TH TL TR TM AE UZ VN YE",
    "africa": "DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW "
              "ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW",
    "america": "AG AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY PE KN LC VC "
               "SR TT US UY VE",
    "oceania": "AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU",
}
REGION = {}
for _region, _codes in _REGIONS.items():
    for _code in _codes.split():
        REGION[_code] = _region
assert len(REGION) == 193

# Display names used instead of the Wikidata label: the label is the long formal
# name, or a variant different from the one the games show. Everything not
# listed here is shown exactly as Wikidata labels it in Russian.
DISPLAY_NAME = {
    "CN": "Китай", "US": "США", "GB": "Великобритания", "KR": "Южная Корея", "KP": "Северная Корея",
    "CD": "ДР Конго", "CG": "Республика Конго", "AE": "ОАЭ", "ZA": "ЮАР", "NL": "Нидерланды", "DK": "Дания",
    "BY": "Беларусь", "MD": "Молдова", "KG": "Киргизия", "TM": "Туркменистан", "TL": "Восточный Тимор",
    "BS": "Багамы", "SC": "Сейшелы", "FM": "Микронезия", "CI": "Кот-д’Ивуар", "PG": "Папуа — Новая Гвинея",
    "RU": "Россия", "IE": "Ирландия", "GE": "Грузия", "MK": "Северная Македония", "SZ": "Эсватини",
    "CV": "Кабо-Верде", "MM": "Мьянма", "CZ": "Чехия",
}

# English display names: the Wikidata English label is often the formal name or a
# variant the games do not use ("People's Republic of China", "Kingdom of the
# Netherlands", "The Gambia"). Everything not listed is shown as Wikidata labels it.
DISPLAY_NAME_EN = {
    "CN": "China", "US": "United States", "GB": "United Kingdom", "KR": "South Korea", "KP": "North Korea",
    "CD": "DR Congo", "CG": "Republic of the Congo", "AE": "United Arab Emirates", "ZA": "South Africa",
    "NL": "Netherlands", "DK": "Denmark", "BS": "Bahamas", "GM": "Gambia", "FM": "Micronesia",
    "CI": "Ivory Coast", "TL": "East Timor", "CZ": "Czechia", "MK": "North Macedonia", "SZ": "Eswatini",
    "CV": "Cape Verde", "MM": "Myanmar", "IE": "Ireland", "GE": "Georgia", "RU": "Russia", "MD": "Moldova",
    "LA": "Laos", "SY": "Syria", "BN": "Brunei", "VN": "Vietnam", "TR": "Turkey",
}
# English names of the primary capitals in PRIMARY_CAPITAL (the entity is matched by
# its Russian label; this is used only if that entity has no English label).
PRIMARY_CAPITAL_EN = {
    "NL": "Amsterdam", "MY": "Kuala Lumpur", "CI": "Yamoussoukro", "BJ": "Porto-Novo", "TZ": "Dodoma",
    "BI": "Gitega", "ME": "Podgorica", "CL": "Santiago", "CH": "Bern", "KR": "Seoul", "GE": "Tbilisi",
    "HN": "Tegucigalpa", "CZ": "Prague",
}

# Countries with several capitals in Wikidata: which one the games ask about.
# The others stay in "capitals" so they are never offered as a wrong answer.
PRIMARY_CAPITAL = {
    "NL": "Амстердам", "MY": "Куала-Лумпур", "CI": "Ямусукро", "BJ": "Порто-Ново", "TZ": "Додома",
    "BI": "Гитега", "ME": "Подгорица", "CL": "Сантьяго", "CH": "Берн", "KR": "Сеул", "GE": "Тбилиси",
    "HN": "Тегусигальпа", "CZ": "Прага",
}

# No capital question at all: several capitals with different roles, a status
# that is disputed, or a move that is under way.
CAPITAL_UNCLEAR = {"ZA", "BO", "IL", "NR", "LK", "SZ", "GQ"}

# P297 = ISO 3166-1 alpha-2          P576 = dissolved, abolished or demolished date
# P36  = capital                     P582 = end time (qualifier)
# P1082 = population                 P2046 = area          P41 = flag image
#
# The query takes every entity with an ISO alpha-2 code and the code is then
# filtered against REGION above. That is deliberate: it does not depend on how
# "sovereign state" or UN membership happen to be modelled for each country.
#
# Capitals come from the full statements (p:/ps:) rather than wdt: so that a
# former capital that is still at normal rank but has an end date is left out.
QUERY = """
SELECT ?country ?countryLabel ?countryEn ?iso ?capital ?capitalLabel ?capitalEn ?capitalRank ?population ?area ?flag WHERE {
  ?country wdt:P297 ?iso .
  FILTER NOT EXISTS { ?country wdt:P576 ?dissolved }
  OPTIONAL {
    ?country p:P36 ?capitalStatement .
    ?capitalStatement ps:P36 ?capital ;
                      wikibase:rank ?capitalRank .
    FILTER (?capitalRank != wikibase:DeprecatedRank)
    FILTER NOT EXISTS { ?capitalStatement pq:P582 ?capitalEnd }
    OPTIONAL { ?capital rdfs:label ?capitalEn . FILTER (LANG(?capitalEn) = "en") }
  }
  OPTIONAL { ?country rdfs:label ?countryEn . FILTER (LANG(?countryEn) = "en") }
  OPTIONAL { ?country wdt:P1082 ?population }
  OPTIONAL { ?country wdt:P2046 ?area }
  OPTIONAL { ?country wdt:P41 ?flag }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ru" }
}
ORDER BY ?iso ?country
"""

_QID = re.compile(r"^Q\d+$")
# Russian text: Cyrillic letters, digits, spaces and a little punctuation.
_RU = re.compile(r"^[А-ЯЁа-яё0-9 .,'’()«»—–-]+$")
_HAS_LETTER = re.compile(r"[А-ЯЁа-яё]")


# English text: Latin letters (also accented: São Tomé, Reykjavík), digits, a little punctuation.
_EN = re.compile(r"^[A-Za-z\u00c0-\u024f0-9 .,'’()—–-]+$")
_HAS_LATIN = re.compile(r"[A-Za-z]")


def is_english(text, max_len=40):
    return (isinstance(text, str) and 0 < len(text) <= max_len and text == text.strip()
            and not _QID.match(text) and bool(_EN.match(text)) and bool(_HAS_LATIN.search(text)))


def _en(text):
    """Wikidata English labels use straight apostrophes; the games use the typographic one."""
    if not isinstance(text, str):
        return None
    return text.strip().replace("'", "’")


def is_russian(text, max_len=40):
    return (isinstance(text, str) and 0 < len(text) <= max_len and text == text.strip()
            and bool(_RU.match(text)) and bool(_HAS_LETTER.search(text)))


def _flag_url(url):
    if not url:
        return None
    url = re.sub(r"^http://", "https://", str(url))
    return url + ("&" if "?" in url else "?") + "width=640"


def _qnum(qid):
    try:
        return int(str(qid)[1:])
    except ValueError:
        return 10 ** 12


def build(ctx):
    rows = ctx.sparql(QUERY)
    ctx.log("%d rows from Wikidata" % len(rows))

    # 1. Group rows by entity (several capitals / populations = several rows).
    entities = {}
    for row in rows:
        qid = row.get("country")
        iso = str(row.get("iso") or "").strip().upper()
        if not qid or not _QID.match(str(qid)) or iso not in REGION:
            continue
        ent = entities.get(qid)
        if ent is None:
            ent = entities[qid] = {"id": qid, "iso": iso, "label": None, "label_en": None, "caps": [], "preferred": [],
                                   "caps_en": {}, "population": None, "area": None, "flag": None}
        label = row.get("countryLabel")
        if isinstance(label, str) and not _QID.match(label):
            ent["label"] = label.strip()
        label_en = _en(row.get("countryEn"))
        if is_english(label_en, 60):
            ent["label_en"] = label_en
        cap = row.get("capitalLabel")
        if isinstance(cap, str) and not _QID.match(cap):
            cap = cap.strip()
            if is_russian(cap, 44) and cap not in ent["caps"]:
                ent["caps"].append(cap)
            cap_en = _en(row.get("capitalEn"))
            if is_russian(cap, 44) and is_english(cap_en, 44):
                ent["caps_en"][cap] = cap_en
            if "PreferredRank" in str(row.get("capitalRank") or "") and cap not in ent["preferred"]:
                ent["preferred"].append(cap)
        pop = row.get("population")
        if isinstance(pop, (int, float)) and not isinstance(pop, bool) and pop > 0:
            ent["population"] = max(ent["population"] or 0, int(pop))
        area = row.get("area")
        if isinstance(area, (int, float)) and not isinstance(area, bool) and area > 0 and ent["area"] is None:
            ent["area"] = int(round(area)) if area >= 10 else round(area, 2)
        if ent["flag"] is None:
            ent["flag"] = _flag_url(row.get("flag"))

    # 2. One entity per ISO code. Some codes are carried by two entities
    #    ("Нидерланды" and "Королевство Нидерландов"): keep the one with a usable
    #    Russian label, the shorter label first, then the older (smaller) id.
    by_iso = {}
    for ent in entities.values():
        usable = is_russian(ent["label"] or "", 60)
        key = (0 if usable else 1, len(ent["label"] or "") if usable else 0, _qnum(ent["id"]))
        cur = by_iso.get(ent["iso"])
        if cur is None or key < cur[0]:
            by_iso[ent["iso"]] = (key, ent)

    items, missing = [], []
    for iso in sorted(REGION):
        if iso not in by_iso:
            missing.append(iso)
            continue
        ent = by_iso[iso][1]
        name = DISPLAY_NAME.get(iso) or ent["label"]
        caps = sorted(ent["caps"])
        primary = None
        want = PRIMARY_CAPITAL.get(iso)
        if want and want in caps:
            primary = want
        elif len(ent["preferred"]) == 1 and ent["preferred"][0] in caps:
            primary = ent["preferred"][0]
        elif len(caps) == 1:
            primary = caps[0]
        elif caps:
            primary = caps[0]                 # shown, but marked unclear below
        item = {"iso": iso, "id": ent["id"], "name": name, "capital": primary, "region": REGION[iso],
                "population": ent["population"], "area": ent["area"], "flag": ent["flag"]}
        if len(caps) > 1:
            item["capitals"] = [primary] + [c for c in caps if c != primary]
        unclear = iso in CAPITAL_UNCLEAR or (
            len(caps) > 1 and iso not in PRIMARY_CAPITAL and len(ent["preferred"]) != 1)
        if unclear or not primary:
            item["capitalUnclear"] = True
        # English twins: the same entities, their English labels
        name_en = DISPLAY_NAME_EN.get(iso) or ent["label_en"]
        if is_english(name_en):
            item["name_en"] = name_en
        if primary:
            cap_en = ent["caps_en"].get(primary) or (PRIMARY_CAPITAL_EN.get(iso) if want == primary else None)
            if is_english(cap_en, 44):
                item["capital_en"] = cap_en
                if len(caps) > 1:
                    others = []
                    for c in item["capitals"][1:]:
                        e = ent["caps_en"].get(c)
                        if is_english(e, 44) and e != cap_en and e not in others:
                            others.append(e)
                    if others:
                        item["capitals_en"] = [cap_en] + others
        items.append(item)

    if missing:
        ctx.log("no Wikidata entity found for: " + " ".join(missing))
    ctx.log("English names: %d, English capitals: %d" % (sum(1 for i in items if "name_en" in i),
                                                          sum(1 for i in items if "capital_en" in i)))
    if len(items) < 185:
        # Far fewer than 193 means the query is broken. Raising fails the build:
        # the hub keeps serving the previous good copy and games fall back.
        raise RuntimeError("only %d of 193 UN member states found" % len(items))
    return {"version": VERSION, "scope": "un-members", "items": items}


def validate(data):
    """Problems that make an item unusable. The hub rejects the build when there
    are more than MAX_PROBLEMS; the game additionally checks every item itself
    and falls back to its bundled record for a country that fails."""
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong or missing version"] * (MAX_PROBLEMS + 1)
    items = data.get("items") or []
    seen_iso, seen_name, seen_cap, seen_name_en = set(), {}, {}, {}
    for it in items:
        iso = it.get("iso")
        tag = "%s (%s)" % (it.get("name"), iso)
        if iso not in REGION:
            problems.append("not a UN member code: " + tag)
            continue
        if iso in seen_iso:
            problems.append("duplicate ISO code: " + tag)
        seen_iso.add(iso)
        if not is_russian(it.get("name")):
            problems.append("name is missing or not Russian: " + tag)
        elif it["name"] in seen_name:
            problems.append("same name for two countries: %s and %s" % (tag, seen_name[it["name"]]))
        else:
            seen_name[it["name"]] = iso
        if it.get("region") != REGION[iso]:
            problems.append("wrong region: " + tag)
        pop = it.get("population")
        if not isinstance(pop, int) or isinstance(pop, bool) or pop < 5000 or pop > 2000000000:
            problems.append("no or absurd population: " + tag)
        area = it.get("area")
        if area is not None and (not isinstance(area, (int, float)) or area <= 0 or area > 20000000):
            problems.append("absurd area: " + tag)
        cap = it.get("capital")
        if cap is None:
            if not it.get("capitalUnclear"):
                problems.append("no capital and not marked unclear: " + tag)
        elif not is_russian(cap, 44):
            problems.append("capital is not Russian text: %s -> %r" % (tag, cap))
        elif not it.get("capitalUnclear"):
            if cap in seen_cap:
                problems.append("same capital for two countries: %s and %s" % (tag, seen_cap[cap]))
            seen_cap[cap] = iso
        caps = it.get("capitals")
        if caps is not None:
            if (not isinstance(caps, list) or len(caps) < 2 or caps[0] != cap
                    or len(set(caps)) != len(caps) or not all(is_russian(c, 44) for c in caps)):
                problems.append("bad capitals list: " + tag)
        # English twins are optional, but when present they must be clean
        if "name_en" in it:
            if not is_english(it["name_en"]):
                problems.append("name_en is not English text: %s -> %r" % (tag, it["name_en"]))
            elif it["name_en"] in seen_name_en:
                problems.append("same English name for two countries: %s and %s" % (tag, seen_name_en[it["name_en"]]))
            else:
                seen_name_en[it["name_en"]] = iso
        cap_en = it.get("capital_en")
        if "capital_en" in it and (cap is None or not is_english(cap_en, 44)):
            problems.append("capital_en is not English text or has no Russian twin: %s -> %r" % (tag, cap_en))
        caps_en = it.get("capitals_en")
        if caps_en is not None:
            if (not isinstance(caps_en, list) or len(caps_en) < 2 or caps_en[0] != cap_en
                    or len(set(caps_en)) != len(caps_en) or not all(is_english(c, 44) for c in caps_en)):
                problems.append("bad capitals_en list: " + tag)
    for iso in sorted(set(REGION) - seen_iso):
        problems.append("missing country: " + iso)
    return problems
