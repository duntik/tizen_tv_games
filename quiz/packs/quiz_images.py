# -*- coding: utf-8 -*-
"""
Content pack for «Квиз»: picture questions from Wikidata (P18 «изображение») with photos from Wikimedia Commons.

English: the same templates with the English labels of the same facts go to "items_en" (texts "What is this
landmark?" …); the game reads them when the TV language is English.

Served by the hub at  /packs/quiz_images.json  as

    {"version": 1, "source": "wikidata+commons", "counts": {"lm": 120, ...},
     "items": [
       {"id": "img:lm:Q243", "type": "image", "category": "geo", "difficulty": 1,
        "text": "Что это за достопримечательность?",
        "options": ["Биг-Бен", "Эйфелева башня", "Колизей", "Тадж-Махал"], "correct": 1,
        "fx": ["zoom", "pixel", "none"],
        "image": {"kind": "photo", "file": "Tour Eiffel Wikimedia Commons.jpg", "w": 2448, "h": 3264,
                  "licence": "CC BY-SA 3.0", "author": "Benh LIEU SONG"}},
       ...]}

This is the shape of the pictures bundled with the game (src/images.js), with image.kind = "photo". The TV loads
https://commons.wikimedia.org/wiki/Special:FilePath/<file>?width=1280 (640 in the «экономное качество» setting) and
shows «Фото: <author>, <licence>, Wikimedia Commons» under every photo, on the question and on the reveal.

Templates: landmarks («Что это?» and «В какой стране?»), animals, birds, paintings by old masters (author and
title; only painters who died before 1900, so the works are in the public domain), dog and cat breeds,
mountains and volcanoes, musical instruments, technology (aircraft and car models, spacecraft, rockets), dishes. Difficulty = rank by sitelinks (number of Wikipedia
editions with an article) within the template, in thirds.

Licences (from the Commons API, prop=imageinfo&iiprop=extmetadata): only public domain / CC0 / CC BY / CC BY-SA
(any version, ported ones too). Skipped: NonFree (fair use), any non-empty Restrictions (trademark, personality
rights…), NC/ND, GFDL-only and FAL (they need the licence text shown), anything unknown. A file without an
author line is used only when it is public domain / CC0.

Family filter: no nudity, war, death or violence — by Wikidata (P180 «изображённый объект» / P136 «жанр») and by a
list of words in the Russian label; humans are excluded from the animals.

NOTE: the SPARQL below was written from knowledge of the Wikidata model and has NOT been executed against the
real service (the development machine cannot reach Wikimedia). Tested with canned rows and a fake Commons API
(tests/fake_commons.py, tests/test_pack.py). Run once on the home server:

    python3 server.py --packs-dir <this folder> --build-pack quiz_images --out /tmp/img.json
"""

import os
import random
import re
from urllib.parse import unquote

NAME = "quiz_images"
TTL_HOURS = 24 * 21
DESCRIPTION = "Квиз: вопросы по фото из Wikidata и Wikimedia Commons (достопримечательности, животные, картины, породы, горы, инструменты, техника, блюда)"
MAX_PROBLEMS = 0
VERSION = 1
MIN_ITEMS = int(os.environ.get("QUIZ_IMAGES_MIN_ITEMS", "60"))

# 1.2.0: the categories of the category files (quiz/questions/*.txt) — the bundled set uses them, no template does.
EXTRA_CATEGORIES = ("capitals", "space", "body", "heroes", "cartoons", "series", "anime", "fantasy", "words", "myth",
                    "art", "football", "games", "cars", "logic", "kids", "retro")
CATEGORIES = ("history", "geo", "science", "film", "music", "lit", "sport", "tech", "food", "animals", "misc") + EXTRA_CATEGORIES

# Russian and English labels; a question needs the labels of its language (items: Russian, items_en: English)
_LABEL = """
  OPTIONAL { ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru") }
  OPTIONAL { ?item rdfs:label ?itemLabelEn . FILTER(LANG(?itemLabelEn) = "en") }
"""
_VALUE = """
  OPTIONAL { ?value rdfs:label ?valueLabel . FILTER(LANG(?valueLabel) = "ru") }
  OPTIONAL { ?value rdfs:label ?valueLabelEn . FILTER(LANG(?valueLabelEn) = "en") }
"""
# Q40446 nude (genre), Q10791 nudity, Q178561 battle, Q4 death, Q198 war, Q132821 murder
_FAMILY = """
  FILTER NOT EXISTS { ?item wdt:P180|wdt:P136 ?bad . VALUES ?bad { wd:Q40446 wd:Q10791 wd:Q178561 wd:Q4 wd:Q198 wd:Q132821 } }
"""

# every query returns ?item ?itemLabel ?img ?sl  (+ ?value ?valueLabel for "the answer is another entity",
# + ?group to prefer wrong options of the same kind)
TEMPLATES = [
    {"key": "lm", "category": "geo", "limit": 160, "text": "Что это за достопримечательность?", "text_en": "What is this landmark?", "fx": ["zoom", "pixel", "none"],
     # tourist attraction, bridge, skyscraper, tower, palace, castle, cathedral, monument, statue; P17 country
     "query": """
SELECT ?item ?itemLabel ?img ?sl ?value ?valueLabel ?group WHERE {
  VALUES ?cls { wd:Q570116 wd:Q12280 wd:Q11303 wd:Q12518 wd:Q16560 wd:Q23413 wd:Q2977 wd:Q4989906 wd:Q179700 }
  ?item wdt:P31 ?cls ; wdt:P18 ?img ; wdt:P17 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 60)
  BIND(?cls AS ?group)
""" + _LABEL + _VALUE + "}",
     "also": {"key": "lmc", "text": "В какой стране находится эта достопримечательность?", "text_en": "In which country is this landmark?", "every": 2}},
    {"key": "an", "category": "animals", "limit": 140, "text": "Что это за животное?", "text_en": "What animal is this?", "fx": ["zoom", "pixel", "none"],
     # species (P105 = Q7432) in the kingdom Animalia (Q729), not birds (Q5113, own template), not humans (Q15978631)
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P105 wd:Q7432 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 110)
  ?item wdt:P171+ wd:Q729 .
  FILTER NOT EXISTS { ?item wdt:P171+ wd:Q5113 }
  FILTER(?item != wd:Q15978631)
""" + _LABEL + "}"},
    {"key": "bd", "category": "animals", "limit": 100, "text": "Что это за птица?", "text_en": "What bird is this?", "fx": ["zoom", "none"],
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P105 wd:Q7432 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 70)
  ?item wdt:P171+ wd:Q5113 .
""" + _LABEL + "}"},
    {"key": "pa", "category": "misc", "limit": 160, "text": "Кто автор этой картины?", "text_en": "Who painted this picture?", "fx": ["zoom", "none"],
     # painting by a human who died before 1900: the work itself is in the public domain
     "query": """
SELECT ?item ?itemLabel ?img ?sl ?value ?valueLabel WHERE {
  ?item wdt:P31 wd:Q3305213 ; wdt:P18 ?img ; wdt:P170 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 35)
  ?value wdt:P31 wd:Q5 ; wdt:P570 ?died . FILTER(YEAR(?died) < 1900)
""" + _FAMILY + _LABEL + _VALUE + "}",
     "also": {"key": "pt", "text": "Как называется эта картина?", "text_en": "What is this painting called?", "every": 2}},
    {"key": "dog", "category": "animals", "limit": 80, "text": "Какая это порода собак?", "text_en": "Which dog breed is this?", "fx": ["zoom", "none"],
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P31 wd:Q39367 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 30)
""" + _LABEL + "}"},
    {"key": "cat", "category": "animals", "limit": 40, "text": "Какая это порода кошек?", "text_en": "Which cat breed is this?", "fx": ["zoom", "none"],
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P31 wd:Q43577 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 25)
""" + _LABEL + "}"},
    {"key": "mt", "category": "geo", "limit": 80, "text": "Что это за гора?", "text_en": "Which mountain is this?", "fx": ["zoom", "pixel", "none"],
     # mountain, volcano, stratovolcano
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  VALUES ?cls { wd:Q8502 wd:Q8072 wd:Q169358 }
  ?item wdt:P31 ?cls ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 50)
""" + _LABEL + "}"},
    {"key": "mi", "category": "music", "limit": 60, "text": "Как называется этот инструмент?", "text_en": "What is this instrument called?", "fx": ["zoom", "none"],
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P279+ wd:Q34379 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 60)
""" + _LABEL + "}"},
    {"key": "tc", "category": "tech", "limit": 120, "text": "Что это за техника?", "text_en": "What is this machine?", "fx": ["zoom", "pixel", "none"],
     # aircraft model, automobile model, spacecraft, launch vehicle (owner's request: more technology);
     # ?group = the class, so that a plane is offered among planes and a rocket among rockets
     "query": """
SELECT ?item ?itemLabel ?img ?sl ?group WHERE {
  VALUES ?cls { wd:Q15056995 wd:Q3231690 wd:Q40218 wd:Q697175 }
  ?item wdt:P31 ?cls ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 40)
  BIND(?cls AS ?group)
""" + _LABEL + "}"},
    {"key": "dish", "category": "food", "limit": 80, "text": "Что это за блюдо?", "text_en": "What dish is this?", "fx": ["zoom", "pixel", "none"],
     # dish (Q746549); drinks are not dishes, but alcoholic beverages (Q154) are excluded explicitly
     "query": """
SELECT ?item ?itemLabel ?img ?sl WHERE {
  ?item wdt:P31|wdt:P279 wd:Q746549 ; wdt:P18 ?img ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 45)
  FILTER NOT EXISTS { ?item wdt:P279|wdt:P31 wd:Q154 }
""" + _LABEL + "}"},
]

# a family game: no picture of these, whatever Wikidata says (stems of Russian words, lower case)
BAD_WORDS = ("казн", "смерт", "убий", "убит", "битв", "сражени", "распят", "голгоф", "снятие с креста", "мучени",
             "усекновени", "юдиф", "саломе", "обнаж", "нагая", "нагой", "венер", "даная", "сусанн", "вирсави",
             "купальщ", "леда", "самоубий", "утоплен", "страшный суд", "ад ", "чума", "войн", "расстрел", "трупы",
             "кровь", "пытк", "скелет", "череп", "паразит", "клещ", "вошь", "глист", "таракан", "пиво", "вино", "водк")

EXCLUDE = {"Q15978631", "Q5"}      # Homo sapiens / human: never «что это за животное?»
_QID = re.compile(r"^Q\d+$")
_CYR = re.compile(r"[А-Яа-яЁё]")
MAX_OPTION = 40
FREE = re.compile(r"^(public domain|pd\b|pd-|cc0|cc[ -]zero|cc[ -]by(-sa)?[ -]\d(\.\d)?(\s+[a-z]{2,3})?$)", re.I)


def _clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def _cap(s):
    return s[:1].upper() + s[1:] if s else s


_LATIN_OK = re.compile(r"^[A-Za-z0-9ÄÖÜäöüé«»\-\. ]+$")


def _ok_label(s, latin=False):
    """A Russian label; for technology also a Latin model name («Boeing 747», «Airbus A380»)."""
    if not s or _QID.match(s) or len(s) > MAX_OPTION:
        return False
    return bool(_CYR.search(s)) or bool(latin and _LATIN_OK.match(s) and re.search(r"[A-Za-z]", s))


BAD_WORDS_EN = ("execution", "death", "murder", "kill", "battle", "war ", "crucifix", "martyr", "nude", "naked", "venus", "massacre",
                "corpse", "dead ", "blood", "suicide", "torture", "beheading", "slaughter", "tick", "leech", "parasite", "worm",
                "skull", "skeleton", "louse", "cockroach", "beer", "wine", "vodka", "whisky", "whiskey", "gin ", "rum ")


def _ok_label_en(s, latin=True):
    """An English label: not a Q-id, at most 40 characters, Latin letters and no Cyrillic."""
    return bool(s) and not _QID.match(s) and len(s) <= MAX_OPTION and not _CYR.search(s) and bool(re.search(r"[A-Za-z]", s))


def family_ok(label):
    low = (" " + label.lower().replace("ё", "е") + " ")
    return not any(w.replace("ё", "е") in low for w in BAD_WORDS + BAD_WORDS_EN)


def file_of(img):
    """P18 comes as http://commons.wikimedia.org/wiki/Special:FilePath/Some%20Name.jpg -> 'Some Name.jpg'."""
    s = str(img or "")
    if "/Special:FilePath/" in s:
        s = s.split("/Special:FilePath/", 1)[1]
    s = unquote(s).replace("_", " ").strip()
    if s.lower().startswith("file:"):
        s = s[5:]
    return s if s and "/" not in s and len(s) <= 240 else None


def _strip_html(s):
    s = re.sub(r"<[^>]+>", " ", str(s or ""))
    s = s.replace("&amp;", "&").replace("&quot;", '"').replace("&#039;", "'").replace("&nbsp;", " ")
    return _clean(s)


def licence_of(meta):
    """extmetadata -> (licence, author) or None when the file cannot be shown with a short credit line."""
    def v(k):
        x = meta.get(k)
        return x.get("value") if isinstance(x, dict) else x
    if str(v("NonFree") or "").lower() in ("true", "1", "yes"):
        return None
    if _clean(v("Restrictions")):
        return None
    lic = _clean(v("LicenseShortName"))
    if not lic or not FREE.match(lic):
        return None
    pd = bool(re.match(r"^(public domain|pd|cc0|cc[ -]zero)", lic, re.I))
    if pd:
        lic = "общественное достояние" if lic.lower().startswith(("public", "pd")) else "CC0"
    author = _strip_html(v("Artist"))
    if author.lower() in ("unknown", "unknown author", "anonymous", "автор неизвестен"):
        author = ""
    if len(author) > 60:
        author = author[:57].rstrip() + "…"
    if not author and not pd:
        return None               # CC BY needs a name
    return lic, author


def fetch_licences(ctx, files):
    """{file: {licence, author, w, h}} for the files Commons says we may show. 50 titles per request."""
    out = {}
    files = sorted(set(files))
    for i in range(0, len(files), 50):
        chunk = files[i:i + 50]
        data = ctx.commons_api({"action": "query", "prop": "imageinfo", "iiprop": "extmetadata|size|mime",
                                "iiextmetadatafilter": "LicenseShortName|Artist|NonFree|Restrictions",
                                "titles": "|".join("File:" + f for f in chunk)})
        q = (data or {}).get("query") or {}
        back = {}
        for n in q.get("normalized") or []:
            back[_clean(n.get("to"))] = _clean(n.get("from"))
        for page in q.get("pages") or []:
            title = _clean(page.get("title"))
            orig = back.get(title, title)
            name = orig[5:] if orig.lower().startswith("file:") else orig
            info = (page.get("imageinfo") or [None])[0]
            if not info or page.get("missing"):
                continue
            mime = str(info.get("mime") or "")
            if not mime.startswith("image/") or mime in ("image/vnd.djvu",):
                continue
            w, h = info.get("width") or 0, info.get("height") or 0
            if min(w, h) < 360:
                continue
            lic = licence_of(info.get("extmetadata") or {})
            if not lic:
                continue
            out[name] = {"licence": lic[0], "author": lic[1], "w": int(w), "h": int(h)}
    return out


def collect(rows):
    facts = {}
    for row in rows:
        item = row.get("item")
        if not item:
            continue
        f = facts.get(item)
        if f is None:
            f = facts[item] = {"id": item, "label": _cap(_clean(row.get("itemLabel"))), "label_en": _cap(_clean(row.get("itemLabelEn"))),
                               "files": set(), "sl": 0, "values": {}, "values_en": {}, "groups": set()}
        fl = file_of(row.get("img"))
        if fl:
            f["files"].add(fl)
        if isinstance(row.get("sl"), (int, float)):
            f["sl"] = max(f["sl"], int(row["sl"]))
        if row.get("value"):
            f["values"][row["value"]] = _cap(_clean(row.get("valueLabel")))
            f["values_en"][row["value"]] = _cap(_clean(row.get("valueLabelEn")))
        if row.get("group"):
            f["groups"].add(row["group"])
    return facts


def _difficulty(rank, total):
    third = float(rank) / max(1, total)
    return 1 if third < 1.0 / 3 else (2 if third < 2.0 / 3 else 3)


def _choice(qid, tpl, text, right, pool, rng, diff, image, group=None):
    seen = set([right.lower()])
    cands = []
    for p in pool:
        k = p["label"].lower()
        if k in seen:
            continue
        seen.add(k)
        cands.append(p)
    rng.shuffle(cands)
    if group:
        close = [c for c in cands if c.get("groups") and c["groups"] & group]
        cands = close + [c for c in cands if c not in close]
    if len(cands) < 3:
        return None
    opts = [c["label"] for c in cands[:3]]
    pos = rng.randrange(4)
    opts.insert(pos, right)
    return {"id": qid, "type": "image", "category": tpl["category"], "difficulty": diff, "text": text,
            "options": opts, "correct": pos, "fx": list(tpl["fx"]), "image": image}


def make_questions(facts, tpl, lic, log=None, lang="ru"):
    key, dropped = tpl["key"], {}
    good = []
    en = lang == "en"
    ok_label = _ok_label_en if en else _ok_label
    if en:     # the same facts with their English labels
        facts = dict((k, dict(f, label=f.get("label_en") or "", values=dict(f.get("values_en") or {}))) for k, f in facts.items())

    def drop(why):
        dropped[why] = dropped.get(why, 0) + 1
    for f in facts.values():
        if f["id"] in EXCLUDE:
            drop("excluded item"); continue
        if not ok_label(f["label"], latin=key == "tc"):
            drop("no label in the language"); continue
        if not family_ok(f["label"]) or any(not family_ok(v) for v in f["values"].values()):
            drop("family filter"); continue
        files = sorted(x for x in f["files"] if x in lic)
        if not files:
            drop("no free image"); continue
        if "value" in tpl["query"] and len(f["values"]) != 1:
            drop("%d values" % len(f["values"])); continue
        if f["values"] and not ok_label(list(f["values"].values())[0]):
            drop("no label of the answer in the language"); continue
        f["file"] = files[0]
        good.append(f)
    # the same label twice = ambiguous options
    by = {}
    for f in good:
        by.setdefault(f["label"].lower(), []).append(f)
    good = [v[0] for v in by.values() if len(v) == 1]
    dropped["same label"] = sum(len(v) for v in by.values() if len(v) > 1)
    good.sort(key=lambda f: (-f["sl"], f["id"]))
    good = good[:tpl["limit"]]
    has_value = "value" in tpl["query"]
    TX = "text_en" if en else "text"
    label_pool = [{"label": f["label"], "groups": f["groups"]} for f in good]
    value_pool, seen = [], set()
    for f in good:
        if f["values"]:
            v = list(f["values"].values())[0]
            if v.lower() not in seen:
                seen.add(v.lower()); value_pool.append({"label": v})
    out = []
    for rank, f in enumerate(good):
        L = lic[f["file"]]
        licence = L["licence"]
        if en and licence == "общественное достояние":
            licence = "public domain"
        image = {"kind": "photo", "file": f["file"], "w": L["w"], "h": L["h"], "licence": licence, "author": L["author"]}
        diff = _difficulty(rank, len(good))
        rng = random.Random(key + ":" + f["id"])
        if key == "pa":
            # «Кто автор?»: the answer is the painter; the title must not name him
            v = list(f["values"].values())[0]
            q = _choice("img:pa:" + f["id"], tpl, tpl[TX], v, value_pool, rng, diff, image)
        elif key in ("lm", "tc"):
            q = _choice("img:%s:%s" % (key, f["id"]), tpl, tpl[TX], f["label"], label_pool, rng, diff, image, f["groups"])
        else:
            q = _choice("img:%s:%s" % (key, f["id"]), tpl, tpl[TX], f["label"], label_pool, rng, diff, image)
        if q:
            out.append(q)
        else:
            drop("too few wrong options")
        also = tpl.get("also")
        if also and rank % also["every"] == 0:
            rng2 = random.Random(also["key"] + ":" + f["id"])
            if also["key"] == "lmc":
                q2 = _choice("img:lmc:" + f["id"], tpl, also[TX], list(f["values"].values())[0], value_pool, rng2, diff, image)
            else:   # «Как называется эта картина?»
                q2 = _choice("img:pt:" + f["id"], tpl, also[TX], f["label"], label_pool, rng2, diff, image)
            if q2:
                out.append(q2)
    if log:
        log("%s: %d questions; dropped %s" % (key, len(out), ", ".join("%d × %s" % (n, w) for w, n in sorted(dropped.items()) if n) or "nothing"))
    return out


def _prefix(qid):
    parts = str(qid).split(":")
    return parts[1] if len(parts) > 2 else parts[0]


def build(ctx):
    items, counts, failed = [], {}, []
    items_en, counts_en = [], {}
    for tpl in TEMPLATES:
        keys = [tpl["key"]] + ([tpl["also"]["key"]] if tpl.get("also") else [])
        try:
            rows = ctx.sparql(tpl["query"])
            ctx.log("%s: %d rows from Wikidata" % (tpl["key"], len(rows)))
            facts = collect(rows)
            files = set()
            for f in facts.values():
                files |= f["files"]
            lic = fetch_licences(ctx, files)
            ctx.log("%s: %d of %d files have a licence we can show" % (tpl["key"], len(lic), len(files)))
            qs = make_questions(facts, tpl, lic, ctx.log)
            qe = make_questions(facts, tpl, lic, ctx.log, "en")
        except Exception as e:
            ctx.log("%s: FAILED (%s)" % (tpl["key"], e))
            failed.append(tpl["key"])
            prev = (ctx.previous or {}).get("items") or []
            qs = [it for it in prev if _prefix(it.get("id", "")) in keys]
            qe = [it for it in ((ctx.previous or {}).get("items_en") or []) if _prefix(it.get("id", "")) in keys]
            if qs:
                ctx.log("%s: kept %d questions from the previous build" % (tpl["key"], len(qs)))
        for q in qs:
            counts[_prefix(q["id"])] = counts.get(_prefix(q["id"]), 0) + 1
        for q in qe:
            counts_en[_prefix(q["id"])] = counts_en.get(_prefix(q["id"]), 0) + 1
        items.extend(qs)
        items_en.extend(qe)
    bad_en = set(p[0] for p in _problems(items_en, "en"))
    items_en = [it for it in items_en if it["id"] not in bad_en]
    bad = set(p[0] for p in _problems(items))
    if bad:
        ctx.log("dropped %d items that failed the final check" % len(bad))
        items = [it for it in items if it["id"] not in bad]
    if len(items) < MIN_ITEMS:
        raise RuntimeError("only %d picture questions (need %d); failed templates: %s" % (len(items), MIN_ITEMS, ", ".join(failed) or "none"))
    ctx.log("English: %d picture questions" % len(items_en))
    return {"version": VERSION, "source": "wikidata+commons", "counts": counts, "failed": failed, "items": items,
            "counts_en": counts_en, "items_en": items_en}


TEXTS = set(t["text"] for t in TEMPLATES) | set(t["also"]["text"] for t in TEMPLATES if t.get("also"))
TEXTS_EN = set(t["text_en"] for t in TEMPLATES) | set(t["also"]["text_en"] for t in TEMPLATES if t.get("also"))


def _problems(items, lang="ru"):
    out, seen = [], set()
    for it in items:
        qid = str(it.get("id"))

        def bad(msg):
            out.append((qid, "%s: %s" % (qid, msg)))
        if not it.get("id") or qid in seen:
            bad("duplicate or missing id")
        seen.add(qid)
        if it.get("type") != "image" or it.get("text") not in (TEXTS_EN if lang == "en" else TEXTS):
            bad("bad type or text"); continue
        if it.get("category") not in CATEGORIES or it.get("difficulty") not in (1, 2, 3):
            bad("bad category or difficulty")
        opts, c = it.get("options"), it.get("correct")
        latin = it.get("text") == "Что это за техника?"
        okl = _ok_label_en if lang == "en" else _ok_label
        if not isinstance(opts, list) or len(opts) != 4 or not all(isinstance(o, str) and okl(o, latin) for o in opts):
            bad("needs 4 Russian options of at most %d characters" % MAX_OPTION); continue
        if len(set(o.lower().replace("ё", "е") for o in opts)) != 4:
            bad("equal options")
        if not isinstance(c, int) or isinstance(c, bool) or not 0 <= c <= 3:
            bad("bad correct index")
        if not all(family_ok(o) for o in opts):
            bad("family filter")
        im = it.get("image") or {}
        if im.get("kind") != "photo" or not isinstance(im.get("file"), str) or not im["file"] or "/" in im["file"]:
            bad("bad image")
        elif not isinstance(im.get("licence"), str) or not (FREE.match(im["licence"]) or im["licence"] in ("общественное достояние", "public domain", "CC0")):
            bad("licence we cannot show: %r" % im.get("licence"))
        elif not im.get("author") and im.get("licence") not in ("общественное достояние", "public domain", "CC0"):
            bad("CC BY without an author")
        elif len(str(im.get("author") or "")) > 80:
            bad("author too long")
        if not isinstance(it.get("fx"), list) or not it["fx"] or any(x not in ("zoom", "pixel", "none") for x in it["fx"]):
            bad("bad fx")
    return out


def validate(data):
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    items = data.get("items")
    if not isinstance(items, list):
        return ["no items"]
    problems = []
    if len(items) < MIN_ITEMS:
        problems.append("only %d picture questions" % len(items))
    problems.extend(p[1] for p in _problems(items))
    if not isinstance(data.get("items_en", []), list):
        problems.append("items_en is not a list")
    else:
        problems.extend("en " + p[1] for p in _problems(data.get("items_en", []), "en"))
    return problems
