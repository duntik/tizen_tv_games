#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Category files of «Квиз» / Quiz (1.2.0): quiz/questions/<id>.txt, one file per category, both languages in it.
A new category is a new file — no code to change: run  python3 tools/build_questions.py  and it is in the game
(the categories screen, the filters, the question card). The format is described in questions/README.md.

read_all() -> (cats, items_ru, items_en, problems)
  cats: [{id, ru, en, mark_ru, mark_en, color, order, builtin, n_ru, n_en}]  (in the order of the files' «order»)
  items_*: question dicts in the shape of the hub pack quiz_questions (version 1)
"""
import glob, os, re, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
QDIR = os.path.join(HERE, "..", "questions")
BUILTIN = ("history", "geo", "science", "film", "music", "lit", "sport", "tech", "food", "animals", "misc", "newyear")
COLORS = ("red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray")
CYR = re.compile("[А-Яа-яЁё]")
HEAD_KEYS = ("id", "prefix", "ru", "en", "mark_ru", "mark_en", "color", "order")


def parse(path):
    """One file -> (meta, {'ru': [rows], 'en': [rows]}, problems). A row is (kind, n, fields, line)."""
    meta, rows, problems = {}, {"ru": [], "en": []}, []
    lang = None
    name = os.path.basename(path)
    with open(path, encoding="utf-8") as f:
        for ln, raw in enumerate(f, 1):
            line = raw.rstrip("\n").strip()
            if not line or line.startswith("#"):
                continue
            where = "%s:%d" % (name, ln)
            if line.startswith("=="):
                lang = line[2:].strip().lower()
                if lang not in rows:
                    problems.append(where + ": unknown language section %r (== ru / == en)" % lang)
                    lang = None
                continue
            if lang is None:
                m = re.match(r"^([a-z_]+)\s*:\s*(.*)$", line)
                if not m or m.group(1) not in HEAD_KEYS:
                    problems.append(where + ": expected «key: value» in the header (%s)" % ", ".join(HEAD_KEYS))
                    continue
                meta[m.group(1)] = m.group(2).strip()
                continue
            if line == "-":                       # a removed question: keeps the numbers of the ones after it
                rows[lang].append(("gone", None, None, where))
                continue
            parts = [p.strip() for p in line.split("|")]
            head = parts[0].lower()
            if re.match(r"^[123]$", head):
                rows[lang].append(("choice", int(head), parts[1:], where))
            elif re.match(r"^n[123]$", head):
                rows[lang].append(("number", int(head[1]), parts[1:], where))
            else:
                problems.append(where + ": a question starts with its difficulty 1, 2 or 3 (or n1–n3 for a number)")
    return meta, rows, problems


def read_all():
    cats, items = [], {"ru": [], "en": []}
    problems, prefixes, ids, texts = [], {}, set(), {"ru": {}, "en": {}}
    for path in sorted(glob.glob(os.path.join(QDIR, "*.txt"))):
        meta, rows, probs = parse(path)
        problems += probs
        name = os.path.basename(path)
        cid = meta.get("id", "")
        if not re.match(r"^[a-z][a-z0-9]{1,15}$", cid):
            problems.append(name + ": id must be 2–16 lowercase letters/digits"); continue
        if name != cid + ".txt" and not name.startswith(cid + "-"):
            problems.append(name + ": the file is named after its id (%s.txt or %s-more.txt)" % (cid, cid))
        pre = meta.get("prefix", "")
        if not re.match(r"^[a-z]{2,3}$", pre):
            problems.append(name + ": prefix must be 2–3 lowercase letters"); continue
        if pre in prefixes:
            problems.append(name + ": prefix %r is taken by %s" % (pre, prefixes[pre])); continue
        prefixes[pre] = name
        builtin = cid in BUILTIN
        if not builtin:
            for k in ("ru", "en"):
                if not meta.get(k):
                    problems.append(name + ": a new category needs its name in «%s:»" % k)
            if meta.get("color", "purple") not in COLORS:
                problems.append(name + ": color is one of " + ", ".join(COLORS))
        n = {"ru": 0, "en": 0}
        for lang in ("ru", "en"):
            for i, (kind, diff, f, where) in enumerate(rows[lang]):
                qid = ("e" if lang == "en" else "") + pre + "%03d" % (i + 1)
                if kind == "gone":
                    continue
                if qid in ids:
                    problems.append(where + ": id %s used twice" % qid)
                ids.add(qid)
                it = None
                if kind == "choice":
                    if len(f) not in (5, 6):
                        problems.append(where + ": need «difficulty | question | right | wrong | wrong | wrong [| explanation]»"); continue
                    text, right, wrong = f[0], f[1], f[2:5]
                    expl = f[5] if len(f) > 5 and f[5] else None
                    opts = list(wrong)
                    pos = zlib.crc32(qid.encode()) % 4
                    opts.insert(pos, right)
                    if len(opts) != 4 or any(not o for o in opts):
                        problems.append(where + ": four non-empty options"); continue
                    if len(set(o.lower() for o in opts)) != 4:
                        problems.append(where + ": two options are the same")
                    if max(len(o) for o in opts) > 40:
                        problems.append(where + ": an option is longer than 40 characters")
                    it = {"id": qid, "type": "choice", "text": text, "options": opts, "correct": pos,
                          "category": cid, "difficulty": diff}
                else:
                    if len(f) < 5:
                        problems.append(where + ": need «nD | question | answer | min | max | unit [| explanation]»"); continue
                    try:
                        ans, lo, hi = int(f[1]), int(f[2]), int(f[3])
                    except ValueError:
                        problems.append(where + ": answer, min and max are whole numbers"); continue
                    if not (lo <= ans <= hi) or ans < 0:
                        problems.append(where + ": the answer is outside min–max")
                    text, expl = f[0], (f[5] if len(f) > 5 and f[5] else None)
                    it = {"id": qid, "type": "number", "text": text, "answer": ans, "min": lo, "max": hi, "unit": f[4],
                          "category": cid, "difficulty": diff}
                if not text or len(text) > 130:
                    problems.append(where + ": the question is empty or longer than 130 characters")
                if expl and len(expl) > 200:
                    problems.append(where + ": the explanation is longer than 200 characters")
                if expl:
                    it["explanation"] = expl
                key = re.sub(r"\W+", " ", text.lower()).strip()
                if key in texts[lang]:
                    problems.append(where + ": the same question as " + texts[lang][key])
                texts[lang][key] = where
                if lang == "en":
                    for p in [text, expl or ""] + (it.get("options") or []) + [it.get("unit") or ""]:
                        if CYR.search(p):
                            problems.append(where + ": Cyrillic in the English section: " + p[:40])
                items[lang].append(it)
                n[lang] += 1
        cats.append({"id": cid, "ru": meta.get("ru", ""), "en": meta.get("en", ""),
                     "mark_ru": meta.get("mark_ru") or meta.get("ru", "")[:2], "mark_en": meta.get("mark_en") or meta.get("en", "")[:2],
                     "color": meta.get("color", "purple"), "order": int(meta.get("order", "50") or 50),
                     "builtin": builtin, "n_ru": n["ru"], "n_en": n["en"]})
    # a category can be spread over several files (id.txt + id-more.txt): one entry, counts added up
    merged = {}
    for c in cats:
        if c["id"] in merged:
            m = merged[c["id"]]; m["n_ru"] += c["n_ru"]; m["n_en"] += c["n_en"]
            for k in ("ru", "en", "mark_ru", "mark_en"):
                m[k] = m[k] or c[k]
        else:
            merged[c["id"]] = c
    cats = sorted(merged.values(), key=lambda c: (c["order"], c["id"]))
    return cats, items["ru"], items["en"], problems


if __name__ == "__main__":
    cats, ru, en, probs = read_all()
    for c in cats:
        print("%-10s %-28s ru %4d  en %4d" % (c["id"], c["ru"] + " / " + c["en"], c["n_ru"], c["n_en"]))
    print("\n".join(probs) if probs else "no problems")
