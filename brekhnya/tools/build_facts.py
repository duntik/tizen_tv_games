#!/usr/bin/env python3
"""Build the «Брехня» question set from tools/facts_*.txt.

Writes:
  src/facts.js                 var BREK_DATA = {...};   (bundled with the TV app)
  packs/brekhnya_facts.json    the same data, served by the hub pack packs/brekhnya_facts.py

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
    {"id": "animals", "name": "Животные", "short": "ЗВЕРИ"},
    {"id": "food", "name": "Еда", "short": "ЕДА"},
    {"id": "history", "name": "История", "short": "ИСТОРИЯ"},
    {"id": "lang", "name": "Язык и слова", "short": "СЛОВА"},
    {"id": "science", "name": "Наука", "short": "НАУКА"},
    {"id": "laws", "name": "Странные законы", "short": "ЗАКОНЫ"},
    {"id": "sport", "name": "Спорт", "short": "СПОРТ"},
    {"id": "kino", "name": "Кино и мультфильмы", "short": "КИНО"},
    {"id": "newyear", "name": "Новогодний выпуск", "short": "ПРАЗДНИК", "season": True},
]
PREFIX = {"animals": "an", "food": "fd", "history": "hi", "lang": "ln", "science": "sc", "laws": "lw", "sport": "sp",
          "kino": "kn", "newyear": "ny"}


def split(s):
    return [x.strip() for x in s.split(";") if x.strip()]


def main():
    items, seen = [], set()
    for path in sorted(glob.glob(os.path.join(ROOT, "tools", "facts_*.txt"))):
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
            iid = PREFIX[cat] + hashlib.md5(q.encode("utf-8")).hexdigest()[:5]
            if iid in seen:
                sys.exit("%s:%d: duplicate question" % (path, no))
            seen.add(iid)
            items.append({"id": iid, "cat": cat, "q": q, "a": variants[0], "alt": alt, "lies": split(lies),
                          "why": why, "src": src})
    data = {"version": 1, "cats": CATS, "items": items}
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
    counts = {}
    for it in items:
        counts[it["cat"]] = counts.get(it["cat"], 0) + 1
    print("%d questions: %s" % (len(items), ", ".join("%s %d" % (k, counts[k]) for k in PREFIX if k in counts)))


if __name__ == "__main__":
    main()
