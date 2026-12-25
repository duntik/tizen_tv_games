#!/usr/bin/env python3
"""Build the «Брехня» question set from tools/facts_*.txt.

Writes:
  src/facts.js                 var BREK_DATA = {...};   (bundled with the TV app)
  packs/brekhnya_facts.json    the same data, served by the hub pack packs/brekhnya_facts.py

Russian questions: tools/facts_1.txt …  → "items"; English questions: tools/facts_en_1.txt … → "items_en"
(rubrics carry name/short and name_en/short_en). Older TV apps ignore items_en.
Line format (see facts_1.txt):  cat | text with ____ | truth ; variants… | house lie ; house lie ; house lie | why | source
"""
import glob
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "packs"))
import brekhnya_facts as pack  # noqa: E402  (validate() lives in the pack so the hub runs the same checks)

CATS = [
    {"id": "animals", "name": "Животные", "short": "ЗВЕРИ", "name_en": "Animals", "short_en": "ANIMALS"},
    {"id": "food", "name": "Еда", "short": "ЕДА", "name_en": "Food", "short_en": "FOOD"},
    {"id": "history", "name": "История", "short": "ИСТОРИЯ", "name_en": "History", "short_en": "HISTORY"},
    {"id": "lang", "name": "Язык и слова", "short": "СЛОВА", "name_en": "Words", "short_en": "WORDS"},
    {"id": "science", "name": "Наука", "short": "НАУКА", "name_en": "Science", "short_en": "SCIENCE"},
    {"id": "laws", "name": "Странные законы", "short": "ЗАКОНЫ", "name_en": "Strange laws", "short_en": "LAWS"},
    {"id": "sport", "name": "Спорт", "short": "СПОРТ", "name_en": "Sport", "short_en": "SPORT"},
    {"id": "kino", "name": "Кино и мультфильмы", "short": "КИНО", "name_en": "Film and TV", "short_en": "FILM & TV"},
    {"id": "newyear", "name": "Новогодний выпуск", "short": "ПРАЗДНИК", "name_en": "Christmas special", "short_en": "FESTIVE",
     "season": True},
]
PREFIX = {"animals": "an", "food": "fd", "history": "hi", "lang": "ln", "science": "sc", "laws": "lw", "sport": "sp",
          "kino": "kn", "newyear": "ny"}


def split(s):
    return [x.strip() for x in s.split(";") if x.strip()]


def read(pattern, tag, seen):
    items = []
    for path in sorted(glob.glob(os.path.join(ROOT, "tools", pattern))):
        for no, line in enumerate(open(path, encoding="utf-8"), 1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split("|")]
            if len(parts) != 6:
                sys.exit("%s:%d: expected 6 fields, got %d" % (path, no, len(parts)))
            cat, q, truth, lies, why, src = parts
            variants = split(truth)
            alt = []
            for v in variants[1:]:
                if v not in alt and v != variants[0]:
                    alt.append(v)
            iid = PREFIX[cat] + tag + hashlib.md5(q.encode("utf-8")).hexdigest()[:5]
            if iid in seen:
                sys.exit("%s:%d: duplicate question" % (path, no))
            seen.add(iid)
            items.append({"id": iid, "cat": cat, "q": q, "a": variants[0], "alt": alt, "lies": split(lies),
                          "why": why, "src": src})
    return items


def main():
    seen = set()
    items = read("facts_[0-9]*.txt", "", seen)        # Russian: facts_1.txt …
    items_en = read("facts_en_*.txt", "e", seen)     # English: facts_en_1.txt …
    data = {"version": 1, "cats": CATS, "items": items, "items_en": items_en}
    problems = pack.validate(data)
    for p in problems:
        print("PROBLEM:", p)
    if problems:
        sys.exit(1)
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "src", "facts.js"), "w", encoding="utf-8") as f:
        f.write("/* «Брехня»: встроенный набор вопросов. Сгенерировано tools/build_facts.py из tools/facts_*.txt — не править вручную. */\n")
        f.write("var BREK_DATA = " + blob + ";\n")
    with open(os.path.join(ROOT, "packs", "brekhnya_facts.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    for label, lst in (("ru", items), ("en", items_en)):
        counts = {}
        for it in lst:
            counts[it["cat"]] = counts.get(it["cat"], 0) + 1
        print("%s: %d questions: %s" % (label, len(lst), ", ".join("%s %d" % (k, counts[k]) for k in PREFIX if k in counts)))


if __name__ == "__main__":
    main()
