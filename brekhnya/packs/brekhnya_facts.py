# -*- coding: utf-8 -*-
"""
Content pack for «Брехня»: surprising-but-true facts with a blank, served by the hub at /packs/brekhnya_facts.json.

The facts are hand-written and hand-checked (there is no live source that produces "a fact with a blank, its true
answer and three convincing lies"), so this pack only serves brekhnya_facts.json from next to this file. It exists so
that the owner can fix or add questions ON THE HOME SERVER without rebuilding the TV app: edit
brekhnya_facts.json (or the game's tools/facts_*.txt and run tools/build_facts.py), then POST
/packs/brekhnya_facts/rebuild. validate() rejects junk, and a failed build never replaces the last good copy.

Shape (version 1):
    {"version": 1,
     "cats":  [{"id": "animals", "name": "Животные", "short": "ЗВЕРИ", "season": false}, ...],
     "items": [{"id": "an1a2b3", "cat": "animals", "q": "У осьминога ____ сердца.", "a": "три",
                "alt": ["3", "трёх"], "lies": ["два", "четыре", "пять"], "why": "…", "src": "ru.wikipedia: …"}, ...]}
"""

import json
import os
import re

NAME = "brekhnya_facts"
TTL_HOURS = 6
DESCRIPTION = "Брехня: факты с пропуском, правда и ложь редакции (из brekhnya_facts.json рядом с паком)"
MAX_PROBLEMS = 0
VERSION = 1

MAX_Q = 150          # characters of the question text
MAX_ANSWER = 30      # the truth and every house lie fit the phone's 30-character limit for lies
MIN_ITEMS = 40
CYR = re.compile(u"[А-Яа-яЁё]")


def build(ctx):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "brekhnya_facts.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    data["version"] = VERSION
    ctx.log("%d questions in %d rubrics" % (len(data.get("items", [])), len(data.get("cats", []))))
    return data


def _norm(s):
    s = s.lower().replace(u"ё", u"е")
    return re.sub(u"[^0-9a-zа-я]+", " ", s).strip()


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["version must be %d" % VERSION]
    cats = {}
    for c in data.get("cats", []):
        if not isinstance(c, dict) or not re.match(r"^[a-z]{2,20}$", str(c.get("id", ""))) or not CYR.search(c.get("name", "") or ""):
            problems.append("bad rubric: %r" % (c,))
            continue
        if c["id"] in cats:
            problems.append("duplicate rubric: %s" % c["id"])
        cats[c["id"]] = 0
    items = data.get("items")
    if not isinstance(items, list) or len(items) < MIN_ITEMS:
        return problems + ["fewer than %d questions" % MIN_ITEMS]
    ids, texts = set(), set()
    for it in items:
        if not isinstance(it, dict):
            problems.append("question is not an object")
            continue
        q = it.get("q") or ""
        tag = "%s (%s)" % (q[:40], it.get("id"))
        if not re.match(r"^[a-z0-9]{3,12}$", str(it.get("id", ""))):
            problems.append("bad id: " + tag)
        if it.get("id") in ids:
            problems.append("duplicate id: " + tag)
        ids.add(it.get("id"))
        if it.get("cat") not in cats:
            problems.append("unknown rubric %r: %s" % (it.get("cat"), tag))
        else:
            cats[it["cat"]] += 1
        if q.count("____") != 1 or len(q) > MAX_Q or not CYR.search(q):
            problems.append("question must be Russian, up to %d characters, with exactly one ____: %s" % (MAX_Q, tag))
        if _norm(q) in texts:
            problems.append("duplicate question: " + tag)
        texts.add(_norm(q))
        a = it.get("a") or ""
        if not a or len(a) > MAX_ANSWER:
            problems.append("truth missing or longer than %d: %s" % (MAX_ANSWER, tag))
        alt = it.get("alt")
        if not isinstance(alt, list) or len(alt) < 2:
            problems.append("needs 2+ variants of the truth besides the main one: " + tag)
        lies = it.get("lies")
        if not isinstance(lies, list) or len(lies) < 3:
            problems.append("needs 3+ house lies: " + tag)
            continue
        truths = set(_norm(x) for x in [a] + (alt or []))
        for lie in lies:
            if not lie or len(lie) > MAX_ANSWER:
                problems.append("house lie empty or too long (%r): %s" % (lie, tag))
            elif _norm(lie) in truths:
                problems.append("house lie equals the truth (%r): %s" % (lie, tag))
        if len(set(_norm(x) for x in lies)) != len(lies):
            problems.append("duplicate house lies: " + tag)
        if not it.get("why") or not it.get("src"):
            problems.append("needs «а вот почему» and a source: " + tag)
    for cid, n in cats.items():
        if n < 5:
            problems.append("rubric %s has only %d questions" % (cid, n))
    return problems
