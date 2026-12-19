# -*- coding: utf-8 -*-
"""
Content pack for the game «Квиз»: quiz questions generated from Wikidata with templates.

Served by the hub at  /packs/quiz_questions.json  as

    {"version": 1, "source": "wikidata", "counts": {"cap": 190, ...},
     "items": [
       {"id": "cap:Q142", "type": "choice", "category": "geo", "difficulty": 1,
        "text": "Какой город — столица государства Франция?",
        "options": ["Лион", "Париж", "Брюссель", "Берн"], "correct": 1},
       {"id": "year:Q47703", "type": "number", "category": "film", "difficulty": 2,
        "text": "В каком году вышел фильм «Крёстный отец» (режиссёр — Фрэнсис Форд Коппола)?",
        "answer": 1972, "min": 1900, "max": 2030, "unit": "г."},
       ...]}

This is exactly the shape of the set bundled with the game (src/questions.js):
    choice: id, type, text, options[4], correct (0..3), category, difficulty (1..3), explanation (optional)
    number: id, type, text, answer, min, max, unit,       category, difficulty,       explanation (optional)
Categories: history geo science film music lit sport tech food animals misc.

How a question is made: one SPARQL query per template returns facts (item, value); a fact becomes a
question only if the item has exactly ONE value, both have Russian labels, the title does not give the
answer away and no other item with the same title has a different answer. The three wrong options are
other values of the same template (other capitals, other directors...), preferring "close" ones (same
continent, a similar year of birth), never a value that is also correct for this item.

NOTE: the SPARQL below was written from knowledge of the Wikidata model and has NOT been executed
against the real service (the development machine cannot reach query.wikidata.org). The builder and
validate() are tested against canned rows (tests/test_pack.py). Run once on the home server:

    python3 server.py --packs-dir <this folder> --build-pack quiz_questions --out /tmp/q.json

A template whose query fails is skipped (its previous questions are kept if there are any); the build
fails only if too few questions remain.
"""

import os
import random
import re

NAME = "quiz_questions"
TTL_HOURS = 24 * 14
DESCRIPTION = "Квиз: вопросы из Wikidata по шаблонам (столицы, авторы, режиссёры, годы фильмов, элементы, оперы, картины, достопримечательности)"
MAX_PROBLEMS = 0            # build() already drops doubtful items; anything validate() finds is a bug
VERSION = 1
# fewer than this in total = broken queries, keep the previous copy (the env var is a test hook)
MIN_ITEMS = int(os.environ.get("QUIZ_PACK_MIN_ITEMS", "150"))

CATEGORIES = ("history", "geo", "science", "film", "music", "lit", "sport", "tech", "food", "animals", "misc",
              "newyear")   # newyear: only the bundled seasonal set uses it; no template generates it

_RU = """
  ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru")
  ?value rdfs:label ?valueLabel . FILTER(LANG(?valueLabel) = "ru")
"""

# Every query returns: ?item ?itemLabel ?value ?valueLabel ?sl  (+ optional ?group / ?near / ?year / ?symbol / ?num)
# wikibase:sitelinks = number of Wikipedia language editions with an article: our measure of fame.
TEMPLATES = [
    {
        "key": "cap", "category": "geo", "limit": 200, "kind": "choice",
        # Q3624078 sovereign state, P36 capital, P576 dissolved, P30 continent
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl ?group WHERE {
  ?item wdt:P31 wd:Q3624078 ; wdt:P36 ?value ; wikibase:sitelinks ?sl .
  FILTER NOT EXISTS { ?item wdt:P576 ?end }
  OPTIONAL { ?item wdt:P30 ?group }
""" + _RU + "}",
        "text": "Какой город — столица государства {item}?",
    },
    {
        "key": "author", "category": "lit", "limit": 400, "kind": "choice",
        # Q7725634 literary work, Q8261 novel, Q25379 play; P50 author; Q5 human; P569 date of birth
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl ?near WHERE {
  VALUES ?cls { wd:Q7725634 wd:Q8261 wd:Q25379 }
  ?item wdt:P31 ?cls ; wdt:P50 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 45)
  ?value wdt:P31 wd:Q5 .
  OPTIONAL { ?value wdt:P569 ?born . BIND(YEAR(?born) AS ?near) }
""" + _RU + "}",
        "text": "Кто написал произведение «{item}»?",
    },
    {
        "key": "director", "category": "film", "limit": 400, "kind": "choice",
        # Q11424 film, P57 director, P577 publication date
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl (MIN(YEAR(?date)) AS ?year) WHERE {
  ?item wdt:P31 wd:Q11424 ; wdt:P57 ?value ; wdt:P577 ?date ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 60)
""" + _RU + "} GROUP BY ?item ?itemLabel ?value ?valueLabel ?sl",
        "text": "Кто режиссёр фильма «{item}» ({year})?",
        "near_from_year": True,
        "also": {"key": "year", "kind": "number", "limit": 300,
                 "text": "В каком году вышел фильм «{item}» (режиссёр — {value})?"},
    },
    {
        "key": "elem", "category": "science", "limit": 100, "kind": "choice",
        # Q11344 chemical element, P246 element symbol, P1086 atomic number
        "query": """
SELECT ?item ?itemLabel ?symbol ?num WHERE {
  ?item wdt:P31 wd:Q11344 ; wdt:P246 ?symbol ; wdt:P1086 ?num .
  FILTER(?num <= 100)
  ?item rdfs:label ?itemLabel . FILTER(LANG(?itemLabel) = "ru")
}""",
        "text": "Какой химический элемент обозначается символом {symbol}?",
    },
    {
        "key": "opera", "category": "music", "limit": 150, "kind": "choice",
        # Q1344 opera, P86 composer
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl ?near WHERE {
  ?item wdt:P31 wd:Q1344 ; wdt:P86 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 25)
  OPTIONAL { ?value wdt:P569 ?born . BIND(YEAR(?born) AS ?near) }
""" + _RU + "}",
        "text": "Кто написал оперу «{item}»?",
    },
    {
        "key": "painting", "category": "misc", "limit": 200, "kind": "choice",
        # Q3305213 painting, P170 creator
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl ?near WHERE {
  ?item wdt:P31 wd:Q3305213 ; wdt:P170 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 30)
  ?value wdt:P31 wd:Q5 .
  OPTIONAL { ?value wdt:P569 ?born . BIND(YEAR(?born) AS ?near) }
""" + _RU + "}",
        "text": "Кто написал картину «{item}»?",
    },
    {
        "key": "site", "category": "geo", "limit": 250, "kind": "choice",
        # P1435 heritage designation = Q9259 UNESCO World Heritage Site, P17 country
        "query": """
SELECT ?item ?itemLabel ?value ?valueLabel ?sl WHERE {
  ?item wdt:P1435 wd:Q9259 ; wdt:P17 ?value ; wikibase:sitelinks ?sl .
  FILTER(?sl >= 55)
  ?value wdt:P31 wd:Q3624078 .
""" + _RU + "}",
        "text": "В какой стране находится объект Всемирного наследия ЮНЕСКО «{item}»?",
    },
]

_QID = re.compile(r"^Q\d+$")
_CYR = re.compile(r"[А-Яа-яЁё]")
_WORD = re.compile(r"[A-Za-zА-Яа-яЁё]+")
MAX_TITLE = 60
MAX_OPTION = 40


def _clean(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


def _cap(s):
    return s[:1].upper() + s[1:] if s else s


def _has_ru(label, allow_digits=False):
    """A usable Russian label: not a bare Q-id and written in Cyrillic (titles like «1984» are fine)."""
    if not label or _QID.match(label):
        return False
    if _CYR.search(label):
        return True
    return bool(allow_digits and re.match(r"^[\d\s.,:!?-]+$", label))


def _gives_away(title, answer):
    """«Автопортрет Ван Гога» must not be asked with the answer «Винсент Ван Гог»."""
    words = _WORD.findall(title.lower().replace("ё", "е"))
    for w in _WORD.findall(answer.lower().replace("ё", "е")):
        if len(w) < 3:
            continue
        stem = w[:max(3, len(w) - 2)]          # «Гога» ~ «Гог», «Польше» ~ «Польша»
        if any(t.startswith(stem) for t in words):
            return True
    return False


def collect(rows, tpl, log=None):
    """Rows of one template -> {item_id: fact}. Merges duplicate rows; keeps every distinct value
    so that ambiguous items can be rejected afterwards."""
    facts = {}
    for row in rows:
        item = row.get("item")
        if not item:
            continue
        f = facts.get(item)
        if f is None:
            f = facts[item] = {"id": item, "label": _clean(row.get("itemLabel")), "values": {},
                               "sl": 0, "groups": set(), "year": None,
                               "symbol": _clean(row.get("symbol")), "num": row.get("num")}
        sl = row.get("sl")
        if isinstance(sl, (int, float)):
            f["sl"] = max(f["sl"], int(sl))
        year = row.get("year")
        if isinstance(year, (int, float)):
            f["year"] = int(year) if f["year"] is None else min(f["year"], int(year))
        if row.get("group"):
            f["groups"].add(row["group"])
        value = row.get("value")
        if value:
            v = f["values"].setdefault(value, {"id": value, "label": _clean(row.get("valueLabel")), "near": None})
            near = row.get("near")
            if isinstance(near, (int, float)):
                v["near"] = int(near) if v["near"] is None else min(v["near"], int(near))
    return facts


def reject_reason(f, tpl):
    """Why this fact cannot become a question, or None."""
    if not _has_ru(f["label"], allow_digits=True):
        return "no Russian label"
    if len(f["label"]) > MAX_TITLE:
        return "title too long"
    if tpl["key"] == "elem":
        if not re.match(r"^[A-Z][a-z]?$", f["symbol"] or ""):
            return "bad symbol"
        return None
    if len(f["values"]) != 1:
        return "%d correct values" % len(f["values"])
    v = list(f["values"].values())[0]
    if not _has_ru(v["label"]):
        return "no Russian label of the answer"
    if len(v["label"]) > MAX_OPTION:
        return "answer too long"
    if tpl["key"] != "cap" and _gives_away(f["label"], v["label"]):
        return "title gives the answer away"
    if tpl["key"] in ("director",):
        if f["year"] is None or not (1888 <= f["year"] <= 2100):
            return "no year"
    return None


def _difficulty(rank, total):
    if total <= 0:
        return 2
    third = float(rank) / total
    return 1 if third < 1.0 / 3 else (2 if third < 2.0 / 3 else 3)


def _wrong_options(rng, right, pool, group=None, near=None):
    """Three plausible wrong answers from `pool` (list of dicts {label, group?, near?}).
    Never a label equal to the right one, never two equal labels."""
    right_key = right.lower()
    cands, seen = [], set([right_key])
    for p in pool:
        k = p["label"].lower()
        if k in seen:
            continue
        seen.add(k)
        cands.append(p)
    if len(cands) < 3:
        return None
    rng.shuffle(cands)
    if group:
        close = [c for c in cands if c.get("groups") and (c["groups"] & group)]
        if len(close) >= 3:
            cands = close + [c for c in cands if c not in close]
            return [c["label"] for c in cands[:3]]
    if near is not None:
        known = [c for c in cands if c.get("near") is not None]
        if len(known) >= 6:
            known.sort(key=lambda c: abs(c["near"] - near))
            top = known[:6]              # the six closest in time, three of them at random
            rng.shuffle(top)
            return [c["label"] for c in top[:3]]
    return [c["label"] for c in cands[:3]]


def make_questions(facts, tpl, log=None):
    """Facts of one template -> list of questions (already checked)."""
    key, dropped = tpl["key"], {}
    good = []
    for f in facts.values():
        why = reject_reason(f, tpl)
        if why:
            dropped[why] = dropped.get(why, 0) + 1
        else:
            good.append(f)

    # the same title with different answers (two films called «Титаник») is ambiguous unless the
    # question text itself tells them apart (films carry the year)
    by_title = {}
    for f in good:
        t = f["label"].lower() + ("|%s" % f["year"] if key == "director" else "")
        by_title.setdefault(t, []).append(f)
    unique = []
    for same in by_title.values():
        if len(same) == 1:
            unique.append(same[0])
        else:
            dropped["same title, different items"] = dropped.get("same title, different items", 0) + len(same)
    good = unique
    good.sort(key=lambda f: (-f["sl"], f["id"]))
    good = good[:tpl["limit"]]

    out = []
    if key == "elem":
        good.sort(key=lambda f: (f["num"] if isinstance(f["num"], (int, float)) else 999, f["id"]))
        names = [{"label": _cap(f["label"]), "num": f["num"]} for f in good]
        for f in good:
            rng = random.Random("elem:" + f["id"])
            n = f["num"] if isinstance(f["num"], (int, float)) else 50
            pool = [p for p in names if isinstance(p["num"], (int, float)) and abs(p["num"] - n) <= 25]
            wrong = _wrong_options(rng, _cap(f["label"]), pool if len(pool) > 6 else names)
            if not wrong:
                continue
            q = _choice("elem:" + f["id"], tpl, tpl["text"].format(symbol=f["symbol"]), _cap(f["label"]), wrong, rng,
                        1 if n <= 20 else (2 if n <= 56 else 3))
            out.append(q)
    else:
        # pool of wrong answers = the answers of the same template
        pool, seen = [], set()
        for f in good:
            v = list(f["values"].values())[0]
            if v["id"] in seen:
                continue
            seen.add(v["id"])
            pool.append({"label": v["label"], "near": v["near"] if not tpl.get("near_from_year") else None,
                         "groups": set(f["groups"]) if key == "cap" else None})
        for rank, f in enumerate(good):
            v = list(f["values"].values())[0]
            rng = random.Random(key + ":" + f["id"])
            wrong = _wrong_options(rng, v["label"], pool,
                                   group=f["groups"] if key == "cap" else None, near=v["near"])
            if not wrong:
                dropped["too few wrong options"] = dropped.get("too few wrong options", 0) + 1
                continue
            text = tpl["text"].format(item=f["label"], year=f["year"], value=v["label"])
            out.append(_choice(key + ":" + f["id"], tpl, text, v["label"], wrong, rng, _difficulty(rank, len(good))))
        also = tpl.get("also")
        if also:
            for rank, f in enumerate(good[:also["limit"]]):
                v = list(f["values"].values())[0]
                out.append({"id": also["key"] + ":" + f["id"], "type": "number", "category": tpl["category"],
                            "difficulty": _difficulty(rank, min(len(good), also["limit"])),
                            "text": also["text"].format(item=f["label"], value=v["label"]),
                            "answer": f["year"], "min": 1888, "max": 2030, "unit": "г."})
    if log and dropped:
        log("%s: dropped %s" % (key, ", ".join("%d × %s" % (n, w) for w, n in sorted(dropped.items()))))
    return out


def _choice(qid, tpl, text, right, wrong, rng, difficulty):
    options = list(wrong)
    pos = rng.randrange(4)
    options.insert(pos, right)
    return {"id": qid, "type": "choice", "category": tpl["category"], "difficulty": difficulty,
            "text": text, "options": options, "correct": pos}


def _prefix(item_id):
    return item_id.split(":", 1)[0]


def build(ctx):
    items, counts, failed = [], {}, []
    for tpl in TEMPLATES:
        keys = [tpl["key"]] + ([tpl["also"]["key"]] if tpl.get("also") else [])
        try:
            rows = ctx.sparql(tpl["query"])
            ctx.log("%s: %d rows from Wikidata" % (tpl["key"], len(rows)))
            qs = make_questions(collect(rows, tpl), tpl, ctx.log)
        except Exception as e:                       # one broken template must not lose the others
            ctx.log("%s: FAILED (%s)" % (tpl["key"], e))
            failed.append(tpl["key"])
            prev = (ctx.previous or {}).get("items") or []
            qs = [it for it in prev if _prefix(str(it.get("id", ""))) in keys]
            if qs:
                ctx.log("%s: kept %d questions from the previous build" % (tpl["key"], len(qs)))
        for q in qs:
            counts[_prefix(q["id"])] = counts.get(_prefix(q["id"]), 0) + 1
        items.extend(qs)
    # anything validate() would complain about is dropped here, item by item
    bad = set()
    for p in _problems(items):
        bad.add(p[0])
    if bad:
        ctx.log("dropped %d items that failed the final check" % len(bad))
        items = [it for it in items if it["id"] not in bad]
    if len(items) < MIN_ITEMS:
        raise RuntimeError("only %d questions (need %d); failed templates: %s"
                           % (len(items), MIN_ITEMS, ", ".join(failed) or "none"))
    return {"version": VERSION, "source": "wikidata", "counts": counts, "failed": failed, "items": items}


def _problems(items, russian_only=True):
    """[(item id, problem text)] — shared by build() (to drop) and validate() (to report).
    russian_only=False skips the "every option is Cyrillic" rule (hand-written sets have «H2O», «ABBA»)."""
    out, seen, by_text = [], set(), {}
    for it in items:
        qid = str(it.get("id"))
        def bad(msg):
            out.append((qid, "%s: %s" % (qid, msg)))
        if not it.get("id") or qid in seen:
            bad("duplicate or missing id")
        seen.add(qid)
        text = it.get("text")
        if not isinstance(text, str) or not _CYR.search(text) or len(text) > 220:
            bad("bad text")
            continue
        if re.search(r"\bQ\d{2,}\b", text):
            bad("Q-id instead of a label in the text")
        if it.get("category") not in CATEGORIES:
            bad("unknown category %r" % it.get("category"))
        if it.get("difficulty") not in (1, 2, 3):
            bad("bad difficulty")
        if it.get("type") == "choice":
            opts, c = it.get("options"), it.get("correct")
            if not isinstance(opts, list) or len(opts) != 4 or not all(isinstance(o, str) and o.strip() for o in opts):
                bad("needs exactly 4 non-empty options")
                continue
            if len(set(o.strip().lower().replace("ё", "е") for o in opts)) != 4:
                bad("equal options")
            if not isinstance(c, int) or isinstance(c, bool) or not (0 <= c <= 3):
                bad("bad correct index")
                continue
            for o in opts:
                if _QID.match(o) or (russian_only and not _CYR.search(o)):
                    bad("option without a Russian label: %r" % o)
                if len(o) > MAX_OPTION:
                    bad("option too long: %r" % o)
            by_text.setdefault(text, []).append(it)
        elif it.get("type") == "number":
            a, lo, hi = it.get("answer"), it.get("min"), it.get("max")
            if not all(isinstance(x, int) and not isinstance(x, bool) for x in (a, lo, hi)) or not (lo <= a <= hi):
                bad("bad number / range")
            by_text.setdefault(text, []).append(it)
        else:
            bad("unknown type %r" % it.get("type"))
    # the same question text must not have two different answers, and no option of a question may
    # be the right answer of its twin
    for text, same in by_text.items():
        if len(same) < 2:
            continue
        answers = set()
        for it in same:
            answers.add(it["options"][it["correct"]].lower() if it["type"] == "choice" else it["answer"])
        if len(answers) > 1:
            for it in same:
                out.append((it["id"], "%s: ambiguous — the same text has %d different answers" % (it["id"], len(answers))))
        else:
            for it in same[1:]:
                out.append((it["id"], "%s: duplicate question text" % it["id"]))
    return out


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["wrong version"]
    items = data.get("items")
    if not isinstance(items, list):
        return ["no items"]
    if len(items) < MIN_ITEMS:
        problems.append("only %d questions" % len(items))
    problems.extend(p[1] for p in _problems(items))
    return problems
