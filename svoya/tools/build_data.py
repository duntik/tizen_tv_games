#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build src/data.js (the bundled Russian question set) from tools/themes/*.txt and src/data-en.js (the English
set, written separately for English-speaking players, not translated) from tools/themes_en/*.txt, and check both.

Text format (one theme per block):
    == Название темы | категория | id
    - вопрос => ответ ; вариант ; вариант // комментарий для ведущего
A line «@festive» switches the rest of the file to New Year content.
Themes have exactly 5 questions (easy -> hard); finals live in 20_finals.txt and have exactly one.

The output has exactly the shape of the hub packs (see src/engine.js, «data shape, version 1»).
Run:  python3 tools/build_data.py         (exit code 1 when a check fails)
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "src", "data.js")
CATS = ("geo", "history", "science", "kids", "film", "lit", "music", "art", "animals", "food", "sport", "words", "misc", "ny")
CYR = re.compile(r"[А-Яа-яЁё]")
LAT = re.compile(r"[A-Za-z]")
LANG = "ru"


def parse(path, finals):
    themes, cur, festive, problems = [], None, False, []
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.strip()
        where = "%s:%d" % (os.path.basename(path), n)
        if not line or line.startswith("#"):
            continue
        if line == "@festive":
            festive = True
            continue
        if line.startswith("=="):
            parts = [p.strip() for p in line[2:].split("|")]
            if len(parts) != 3:
                problems.append(where + ": header needs «title | cat | id»")
                continue
            cur = {"id": parts[2], "title": parts[0], "cat": parts[1], "qs": []}
            if festive:
                cur["ny"] = True
            themes.append(cur)
            continue
        if line.startswith("- "):
            if cur is None:
                problems.append(where + ": question outside a theme")
                continue
            body = line[2:]
            comment = ""
            if " // " in body:
                body, comment = body.split(" // ", 1)
            if " => " not in body:
                problems.append(where + ": no « => »")
                continue
            q, ans = body.split(" => ", 1)
            answers = [a.strip() for a in ans.split(" ; ") if a.strip()]
            item = {"q": q.strip(), "a": answers[0]}
            if len(answers) > 1:
                item["alt"] = answers[1:]
            if comment.strip():
                item["c"] = comment.strip()
            cur["qs"].append(item)
            continue
        problems.append(where + ": cannot parse: " + line[:40])
    return themes, problems


def check_theme(t, want):
    p = []
    name = "%s «%s»" % (t["id"], t["title"])
    if not re.match(r"^[a-z][a-z0-9_]{1,30}$", t["id"]):
        p.append(name + ": bad id")
    if t["cat"] not in CATS:
        p.append(name + ": unknown category " + t["cat"])
    if t["ny"] if "ny" in t else False:
        if t["cat"] != "ny":
            p.append(name + ": festive theme must have category ny")
    elif t["cat"] == "ny":
        p.append(name + ": category ny outside @festive")
    if not (2 <= len(t["title"]) <= 34):
        p.append(name + ": title length %d" % len(t["title"]))
    if len(t["qs"]) != want:
        p.append(name + ": %d questions, need %d" % (len(t["qs"]), want))
    seen = set()
    for q in t["qs"]:
        if LANG == "ru" and not CYR.search(q["q"]):
            p.append(name + ": question without Russian text: " + q["q"][:30])
        if LANG == "en" and (CYR.search(q["q"] + q["a"] + "".join(q.get("alt", [])) + q.get("c", "") + t["title"]) or not LAT.search(q["q"])):
            p.append(name + ": English question with Cyrillic or without Latin text: " + q["q"][:30])
        if not (8 <= len(q["q"]) <= 170):
            p.append(name + ": question length %d: %s" % (len(q["q"]), q["q"][:40]))
        for a in [q["a"]] + q.get("alt", []):
            if not (1 <= len(a) <= 44):
                p.append(name + ": answer length: " + a)
        key = q["a"].lower()
        if key in seen:
            p.append(name + ": answer repeated in the theme: " + q["a"])
        seen.add(key)
        if len(q.get("c", "")) > 140:
            p.append(name + ": comment too long: " + q["c"][:40])
        if "«" in q["q"] and q["q"].count("«") != q["q"].count("»"):
            p.append(name + ": unbalanced quotes: " + q["q"][:40])
    return p


def main():
    global LANG
    rc = 0
    for lang, folder, out, var, title, min_reg in (("ru", "themes", OUT, "SVOYA_DATA", "Наши темы", 40),
                                                    ("en", "themes_en", os.path.join(ROOT, "src", "data-en.js"), "SVOYA_DATA_EN", "Our themes", 30)):
        LANG = lang
        rc |= build(folder, out, var, title, min_reg)
    return rc


def build(folder, OUT, var, title, min_reg):
    themes, finals, problems = [], [], []
    for fn in sorted(os.listdir(os.path.join(HERE, folder))):
        if not fn.endswith(".txt"):
            continue
        is_final = fn.startswith("20_")
        got, pr = parse(os.path.join(HERE, folder, fn), is_final)
        problems += pr
        for t in got:
            problems += check_theme(t, 1 if is_final else 5)
            if is_final:
                f = {"id": t["id"], "title": t["title"], "cat": t["cat"], "q": t["qs"][0] if t["qs"] else None}
                if t.get("ny"):
                    f["ny"] = True
                finals.append(f)
            else:
                themes.append(t)
    ids = {}
    for t in themes + finals:
        if t["id"] in ids:
            problems.append("duplicate id " + t["id"])
        ids[t["id"]] = 1
    titles = {}
    for t in themes:
        k = t["title"].lower()
        if k in titles:
            problems.append("duplicate title " + t["title"])
        titles[k] = 1
    reg = [t for t in themes if not t.get("ny")]
    ny = [t for t in themes if t.get("ny")]
    regf = [f for f in finals if not f.get("ny")]
    nyf = [f for f in finals if f.get("ny")]
    if len(reg) < min_reg:
        problems.append("only %d regular themes (need %d+)" % (len(reg), min_reg))
    if len(ny) < 6:
        problems.append("only %d New Year themes (need 6+)" % len(ny))
    if len(regf) < 8 or len(nyf) < 3:
        problems.append("too few finals: %d + %d" % (len(regf), len(nyf)))
    data = {"version": 1, "source": "bundled", "title": title, "themes": themes, "finals": finals}
    if LANG == "en":
        data["lang"] = "en"
    js = ("/* GENERATED by tools/build_data.py from tools/" + folder + "/*.txt — do not edit by hand.\n"
          "   Written for this game, CC0. Shape: see «data shape, version 1» in engine.js. */\n"
          "var " + var + " = " + json.dumps(data, ensure_ascii=False, indent=0, separators=(",", ":")) + ";\n")
    if problems:
        print("PROBLEMS:")
        for p in problems:
            print("  " + p)
        return 1
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(js)
    nq = sum(len(t["qs"]) for t in themes) + len(finals)
    print("OK: %d themes (%d regular, %d New Year), %d finals (%d + %d), %d questions, %d bytes -> %s"
          % (len(themes), len(reg), len(ny), len(finals), len(regf), len(nyf), nq, len(js.encode("utf-8")), OUT))
    cats = {}
    for t in themes:
        cats[t["cat"]] = cats.get(t["cat"], 0) + 1
    print("categories: " + ", ".join("%s %d" % kv for kv in sorted(cats.items())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
