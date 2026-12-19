# -*- coding: utf-8 -*-
"""
Content pack for «Шпион»: locations and roles, served by the hub at /packs/spy_locations.json.

Unlike the Wikidata packs of the other games this one has no internet source — Wikidata has no notion of
"roles at a location", and the lists are written by hand. The pack exists so that the owner can edit or extend
the locations ON THE HOME SERVER without rebuilding the TV app:

    packs/spy_locations.py      this file
    packs/spy_locations.json    the data (same shape as the game's bundled src/locations.js)

Edit spy_locations.json next to this file (or run tools/build_locations.py of the game, which regenerates it from
tools/locations.txt), then `POST /packs/spy_locations/rebuild` (or wait for the TTL). validate() rejects junk, and a
failed build never replaces the last good copy, so a typo in the file cannot break the game: the TV keeps using the
cached copy or its bundled set.

Shape (version 1):
    {"version": 1,
     "kinds": [{"id": "trans", "name": "Транспорт и дорога"}, ...],
     "sets":  [{"id": "classic", "name": "Классика", "sub": "…", "season": false}, ...],
     "locations": [{"id": "bank", "set": "classic", "kind": "work", "name": "Банк",
                    "roles": ["Управляющий банком", "Кассир", ...]}, ...]}
"""

import json
import os
import re

NAME = "spy_locations"
TTL_HOURS = 6
DESCRIPTION = "Шпион: локации и роли (из spy_locations.json рядом с паком)"
MAX_PROBLEMS = 0
VERSION = 1

MIN_ROLES = 7
MAX_ROLES = 12
MAX_NAME = 26
MAX_ROLE = 34
CYR = re.compile(u"[А-Яа-яЁё]")


def build(ctx):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "spy_locations.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    data["version"] = VERSION
    ctx.log("%d locations in %d sets" % (len(data.get("locations", [])), len(data.get("sets", []))))
    return data


def validate(data):
    problems = []
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return ["version must be %d" % VERSION]
    kinds = {k.get("id") for k in data.get("kinds", []) if isinstance(k, dict) and k.get("name")}
    sets = {}
    for s in data.get("sets", []):
        if not isinstance(s, dict) or not s.get("id") or not s.get("name") or not CYR.search(s.get("name", "")):
            problems.append("bad set: %r" % (s,))
            continue
        if s["id"] in sets:
            problems.append("duplicate set id: %s" % s["id"])
        sets[s["id"]] = 0
    if not kinds:
        problems.append("no kinds")
    ids, names = set(), set()
    for loc in data.get("locations", []):
        if not isinstance(loc, dict):
            problems.append("location is not an object")
            continue
        name = loc.get("name") or ""
        tag = "%s (%s)" % (name or "?", loc.get("id"))
        if not re.match(r"^[a-z0-9_]{2,40}$", str(loc.get("id", ""))):
            problems.append("bad id: " + tag)
        if loc.get("id") in ids:
            problems.append("duplicate id: " + tag)
        ids.add(loc.get("id"))
        if not name or len(name) > MAX_NAME or not CYR.search(name):
            problems.append("bad name (Russian, up to %d characters): %s" % (MAX_NAME, tag))
        if name.lower() in names:
            problems.append("duplicate name: " + tag)
        names.add(name.lower())
        if loc.get("set") not in sets:
            problems.append("unknown set %r: %s" % (loc.get("set"), tag))
        else:
            sets[loc["set"]] += 1
        if loc.get("kind") not in kinds:
            problems.append("unknown kind %r: %s" % (loc.get("kind"), tag))
        roles = loc.get("roles")
        if not isinstance(roles, list) or not (MIN_ROLES <= len(roles) <= MAX_ROLES):
            problems.append("needs %d..%d roles: %s" % (MIN_ROLES, MAX_ROLES, tag))
            continue
        seen = set()
        for r in roles:
            if not isinstance(r, str) or not r.strip() or len(r) > MAX_ROLE or not CYR.search(r):
                problems.append("bad role %r: %s" % (r, tag))
            elif r.lower() in seen:
                problems.append("duplicate role %r: %s" % (r, tag))
            seen.add(str(r).lower())
    for sid, n in sets.items():
        if n < 6:
            problems.append("set %s has only %d locations (need 6+)" % (sid, n))
    if len(ids) < 30:
        problems.append("only %d locations" % len(ids))
    return problems
