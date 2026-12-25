# -*- coding: utf-8 -*-
"""
Content pack for «Кодовые имена»: the word lists, served by the hub at /packs/codenames_words.json.

The lists are written by hand (there is no internet source of good words for a word-association game), so this pack makes no
network requests. It exists so that the owner can add or remove words ON THE HOME SERVER without rebuilding the TV
app: edit codenames_words.json next to this file (or tools/words.txt of the game + `python3 tools/build_words.py`),
then `POST /packs/codenames_words/rebuild` (or wait for the TTL). validate() rejects junk, and a failed build never
replaces the last good copy, so a typo cannot break the game: the TV keeps its cached copy or its bundled lists.

Shape (version 1):
    {"version": 1,
     "sets":  [{"id": "classic", "name": "Классика", "sub": "…", "season": false, "trap": "Убийца"}, ...],
     "words": {"classic": ["ключ", "коса", ...], "kids": [...], "newyear": [...]},
     "en": {"sets": [...], "words": {...}}}      English words (own lists, same set ids; the game in English uses them)
"""

import json
import os
import re

NAME = "codenames_words"
TTL_HOURS = 6
DESCRIPTION = "Кодовые имена: словари (из codenames_words.json рядом с паком)"
MAX_PROBLEMS = 0
VERSION = 1

MIN_WORDS = 60          # a set needs enough words for several boards without repeats
MAX_LETTERS = 16        # longest card text the TV grid shows comfortably (two words included)
WORD = re.compile(u"^[А-ЯЁа-яё]+(?:[- ][А-ЯЁа-яё]+)?$")
WORD_EN = re.compile(u"^[A-Za-z]+(?:[- ][A-Za-z]+)?$")
BANNED_EN = re.compile(u"^(beer|wine|vodka|whisky|champagne|cigar|tobacco|death|dead|corpse|murder|gun|pistol|rifle|bomb|grenade|drug|blood|casino|poker)$")
# whole words or word starts that have no place in a family game (alcohol, tobacco, weapons, death, blood)
BANNED = re.compile(u"^(водк|пиво|пивн|вино$|вина$|шампанск|коньяк|сигар|табак|смерт|труп|убий|пистолет|автомат$|бомб|граната|наркот|кровь|крови)")


def build(ctx):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "codenames_words.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    data["version"] = VERSION
    ctx.log(", ".join("%s %d" % (k, len(v)) for k, v in sorted(data.get("words", {}).items())))
    return data


def validate(data):
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["version must be %d" % VERSION]
    problems = check(data, WORD, BANNED, u"[А-Яа-яЁё]", "Russian")
    en = data.get("en")
    if en is not None:
        if not isinstance(en, dict):
            problems.append("en must be an object")
        else:
            problems += ["en: " + p for p in check(en, WORD_EN, BANNED_EN, u"[A-Za-z]", "English")]
    return problems


def check(data, WORD, BANNED, ALPHA, lang):
    problems = []
    sets = data.get("sets")
    words = data.get("words")
    if not isinstance(sets, list) or not sets:
        return ["no sets"]
    if not isinstance(words, dict):
        return ["no words"]
    seen_ids = set()
    for s in sets:
        if not isinstance(s, dict) or not re.match(r"^[a-z0-9_]{2,20}$", str(s.get("id", ""))):
            problems.append("bad set: %r" % (s,))
            continue
        if s["id"] in seen_ids:
            problems.append("duplicate set id: %s" % s["id"])
        seen_ids.add(s["id"])
        for k in ("name", "sub", "trap"):
            if not isinstance(s.get(k), str) or not re.search(ALPHA, s.get(k, "")):
                problems.append("set %s: %s must be %s text" % (s["id"], k, lang))
        lst = words.get(s["id"])
        if not isinstance(lst, list) or len(lst) < MIN_WORDS:
            problems.append("set %s: needs at least %d words" % (s["id"], MIN_WORDS))
            continue
        low = set()
        for w in lst:
            if not isinstance(w, str) or not WORD.match(w):
                problems.append("set %s: bad word %r (%s letters, one or two words)" % (s["id"], w, lang))
                continue
            if len(w) > MAX_LETTERS:
                problems.append("set %s: too long for a card: %s" % (s["id"], w))
            k = w.lower().replace(u"ё", u"е")
            if k in low:
                problems.append("set %s: duplicate %s" % (s["id"], w))
            low.add(k)
            if any(BANNED.match(part) for part in re.split(u"[- ]", k)):
                problems.append("set %s: not for a family game: %s" % (s["id"], w))
    if not any(not s.get("season") for s in sets if isinstance(s, dict)):
        problems.append("no year-round set")
    return problems
