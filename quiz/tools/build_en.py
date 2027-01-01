#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Checks tools/questions_en.py and tools/rounds_en.py and writes src/questions-en.js (var QUIZ_BUNDLED_EN) and
src/extra-en.js (var QUIZ_EXTRA_EN): the English bundled set, same shapes as the Russian files.
Ids get an «e» in front (eh01, etf001…) so that the «already shown» memory never mixes the two languages.
Run by build_questions.py (or alone: python3 tools/build_en.py)."""
import json, os, re, sys, zlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import questions_en as S
import rounds_en as RS

PREFIX = {"history": "h", "geo": "g", "science": "s", "film": "f", "music": "m", "lit": "l",
          "sport": "p", "tech": "t", "food": "e", "animals": "a", "misc": "x", "newyear": "y"}
CYR = re.compile("[А-Яа-яЁё]")
problems, texts, items = [], set(), []


def latin(qid, *parts):
    for p in parts:
        if p and CYR.search(str(p)): problems.append(qid + ": Cyrillic in English text: " + str(p)[:40])


for cat, rows in S.CHOICE.items():
    for i, (diff, text, right, wrong, expl) in enumerate(rows):
        qid = "e%s%02d" % (PREFIX[cat], i + 1)
        opts = list(wrong); pos = zlib.crc32(qid.encode()) % 4; opts.insert(pos, right)
        if len(set(o.lower() for o in opts)) != 4: problems.append(qid + ": duplicate options")
        if len(wrong) != 3: problems.append(qid + ": need 3 wrong")
        if diff not in (1, 2, 3): problems.append(qid + ": difficulty")
        if len(text) > 120: problems.append(qid + ": text too long (%d)" % len(text))
        if max(len(o) for o in opts) > 40: problems.append(qid + ": option too long")
        if text in texts: problems.append(qid + ": duplicate text")
        latin(qid, text, expl, *opts)
        texts.add(text)
        it = {"id": qid, "type": "choice", "text": text, "options": opts, "correct": pos, "category": cat, "difficulty": diff}
        if expl: it["explanation"] = expl
        items.append(it)
NUMBERS = [("en%02d" % (i + 1), r) for i, r in enumerate(S.NUMBER)] + [("eyn%02d" % (i + 1), r) for i, r in enumerate(S.NUMBER_NEWYEAR)]
for qid, (diff, cat, text, ans, lo, hi, unit, expl) in NUMBERS:
    if (cat == "newyear") != qid.startswith("eyn"): problems.append(qid + ": festive numbers go to NUMBER_NEWYEAR")
    if not (lo <= ans <= hi): problems.append(qid + ": answer outside min/max")
    if cat not in PREFIX: problems.append(qid + ": category")
    if text in texts: problems.append(qid + ": duplicate text")
    latin(qid, text, expl, unit)
    texts.add(text)
    it = {"id": qid, "type": "number", "text": text, "answer": ans, "min": lo, "max": hi, "unit": unit, "category": cat, "difficulty": diff}
    if expl: it["explanation"] = expl
    items.append(it)

# 1.2.0: the English sections of the category files quiz/questions/*.txt
import build_cats as BC
CAT_META, _cat_ru, CAT_EN, _cat_problems = BC.read_all()
PREFIX.update({c["id"]: None for c in CAT_META if c["id"] not in PREFIX})
for it in CAT_EN:
    if it["text"] in texts: problems.append(it["id"] + ": duplicate text (also in tools/) " + it["text"][:50])
    texts.add(it["text"])
    items.append(it)

extra = {"version": 1, "tf": [], "order": [], "odd": [], "clues": [], "multi": [], "letters": []}
seen = set()


def uniq(qid, key):
    if (qid[:3], key) in seen: problems.append(qid + ": duplicate " + key)
    seen.add((qid[:3], key))


for i, (cat, diff, text, truth, expl) in enumerate(RS.TF):
    qid = "etf%03d" % (i + 1); uniq(qid, text); latin(qid, text, expl)
    if len(text) > 120: problems.append(qid + ": text too long")
    it = {"id": qid, "text": text, "truth": truth, "category": cat, "difficulty": diff}
    if expl: it["explanation"] = expl
    extra["tf"].append(it)
for i, (cat, diff, text, rows) in enumerate(RS.ORDER):
    qid = "eor%03d" % (i + 1); uniq(qid, text + "|" + rows[0][0]); latin(qid, text, *[r[0] for r in rows])
    if len(rows) != 4 or len(set(r[0] for r in rows)) != 4 or any(len(r[0]) > 42 for r in rows): problems.append(qid + ": 4 distinct items ≤ 42")
    extra["order"].append({"id": qid, "text": text, "items": [r[0] for r in rows], "values": [r[1] for r in rows], "category": cat, "difficulty": diff})
for i, (cat, diff, text, odd, others, expl) in enumerate(RS.ODD):
    qid = "eod%03d" % (i + 1); uniq(qid, (text or "") + "|" + odd); latin(qid, text, expl, odd, *others)
    opts = list(others); pos = zlib.crc32(qid.encode()) % 4; opts.insert(pos, odd)
    if len(set(o.lower() for o in opts)) != 4 or max(len(o) for o in opts) > 40: problems.append(qid + ": options")
    it = {"id": qid, "text": text or "Which is the odd one out?", "options": opts, "correct": pos, "category": cat, "difficulty": diff}
    if expl: it["explanation"] = expl
    extra["odd"].append(it)
for i, (cat, diff, text, clues, ans, wrong, expl) in enumerate(RS.CLUES):
    qid = "ecl%03d" % (i + 1); uniq(qid, ans); latin(qid, text, ans, *(clues + wrong))
    opts = list(wrong); pos = zlib.crc32(qid.encode()) % 4; opts.insert(pos, ans)
    if len(clues) != 3 or any(len(c) > 80 for c in clues): problems.append(qid + ": 3 clues ≤ 80")
    if len(set(o.lower() for o in opts)) != 4: problems.append(qid + ": duplicate options")
    for c in clues:
        for w in ans.lower().replace("-", " ").split():
            if len(w) >= 4 and w in c.lower(): problems.append(qid + ": a clue gives the answer away: " + c)
    it = {"id": qid, "text": text, "clues": clues, "options": opts, "correct": pos, "category": cat, "difficulty": diff}
    if expl: it["explanation"] = expl
    extra["clues"].append(it)
for i, (cat, diff, text, right, wrong) in enumerate(RS.MULTI):
    qid = "emu%03d" % (i + 1); uniq(qid, text + "|" + right[0]); latin(qid, text, *(right + wrong))
    opts = right + wrong
    order = sorted(range(6), key=lambda k: zlib.crc32((qid + str(k)).encode()))
    opts = [opts[k] for k in order]
    correct = sorted(order.index(k) for k in range(len(right)))
    if len(opts) != 6 or not 2 <= len(right) <= 4 or len(set(o.lower() for o in opts)) != 6 or max(len(o) for o in opts) > 32:
        problems.append(qid + ": 6 distinct options ≤ 32, 2..4 right")
    extra["multi"].append({"id": qid, "text": text, "options": opts, "correct": correct, "category": cat, "difficulty": diff})
for i, (cat, diff, text, ans, alts) in enumerate(RS.LETTERS):
    qid = "elt%03d" % (i + 1); uniq(qid, ans); latin(qid, text, ans)
    if not re.match(r"^[A-Za-z]{3,12}$", ans): problems.append(qid + ": one word of 3..12 letters: " + ans)
    if ans.lower() in text.lower(): problems.append(qid + ": the question contains the answer")
    extra["letters"].append({"id": qid, "text": text, "answer": ans, "alts": alts, "category": cat, "difficulty": diff})

if problems:
    print("ENGLISH PROBLEMS:\n" + "\n".join(problems)); sys.exit(1)
ROOT = os.path.join(HERE, "..")
with open(os.path.join(ROOT, "src", "questions-en.js"), "w", encoding="utf-8") as f:
    f.write("/* Generated by tools/build_en.py from tools/questions_en.py — do not edit by hand.\n"
            "   English bundled questions, written for this game. Same shape as the hub pack quiz_questions, version 1. */\n")
    f.write("var QUIZ_BUNDLED_EN = " + json.dumps({"version": 1, "source": "bundled", "lang": "en", "items": items},
                                                  ensure_ascii=False, separators=(",", ":")).replace('},{"id"', '},\n{"id"') + ";\n")
with open(os.path.join(ROOT, "src", "extra-en.js"), "w", encoding="utf-8") as f:
    f.write("/* Generated by tools/build_en.py from tools/rounds_en.py — do not edit by hand.\n"
            "   English content of the special round types. Version 1. */\n")
    f.write("var QUIZ_EXTRA_EN = " + json.dumps(extra, ensure_ascii=False, separators=(",", ":")).replace('},{"id"', '},\n{"id"') + ";\n")
from collections import Counter
print("English: choice %d, number %d, by category %s" % (sum(1 for i in items if i["type"] == "choice"), sum(1 for i in items if i["type"] == "number"),
      dict(Counter(i["category"] for i in items))))
print("English extra:", {k: len(v) for k, v in extra.items() if isinstance(v, list)})
