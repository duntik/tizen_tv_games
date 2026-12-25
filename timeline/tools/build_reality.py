#!/usr/bin/env python3
"""Builds the «Русские реалити» hall: tools/reality_*.json -> src/reality-data.js

    python3 tools/build_reality.py            # write src/reality-data.js and print a summary
    python3 tools/build_reality.py --check    # only check, write nothing (exit 1 on problems)

Input: every tools/reality_*.json (in name order), each a JSON list of
    {"t": "card text", "d": "optional second line (usually the show)", "y": 2004, "src": "where the year was checked"}

Rules (the same as for the hand-written halls in src/data.js):
  * t 3..70 characters, d at most 60 (the card layout; tests/test_solo.py measures the real fit);
  * the text never gives the year away: no 4-digit number, not the year itself;
  * Russian text, a sane year (1990 .. this year);
  * family game: a few words drop a card (see BLOCK);
  * duplicates: the same text, or the same show in the same year with mostly the same words
    (both research files may describe one event) -> the first one is kept.
Same-year cards are allowed in the hall: the game never deals two events of one year into
one deck (uniqueYears() in game.js), so a busy year only adds variety.

FIX below rewrites a card's text without touching the research files.
Output: src/reality-data.js defines window.TIMELINE_REALITY = [[t, y, d?], ...], which
src/data.js turns into the hall `reality` (ids b-reality-N, in this file's order)."""
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
OUT = os.path.join(GAME, "src", "reality-data.js")
MAX_T, MAX_D = 70, 60
MIN_YEAR = 1990
_CYR = re.compile(u"[А-Яа-яЁё]")
BLOCK = re.compile(u"убий|умер|смерт|гибел|погиб|суицид|самоуб|алкогол|пьян|наркот|секс|интим|постел|изнасил|"
                   u"\\bдрак[аиуео]й?\\b|подрал|избил|избие|арест|тюрьм|уголовн|суд над|мат(?:ом|ерн)|голая|голый|обнаж",
                   re.I | re.U)
FIX = {
    # "текст как в исследовании": "текст на карте",
    u"Хаматова и Костомаров — чемпионы «Ледникового периода»":
        u"Хаматова и Костомаров выиграли «Ледниковый период»",       # five lines on the line card
}
# cards left out on purpose (exact text as in the research file)
SKIP = {
}
STOP = set(u"в во на и с со по из за к ко у о об от до для а но же ли не что как это шоу проект "
           u"сезон сезона сезоне выпуск впервые первый первая первое первые вышел вышла вышло стартовал "
           u"стартовала начался началось новый новая".split())


def norm(s):
    s = (s or u"").lower().replace(u"ё", u"е")
    return re.sub(u"[^a-zа-я0-9]+", u" ", s).strip()


def words(s):
    return set(w for w in norm(s).split() if w not in STOP and len(w) > 2)


def show_of(t, d):
    """The show a card is about: the first «quoted» name in the text, else in the second line."""
    for s in (t, d or u""):
        m = re.search(u"«([^»]+)»", s)
        if m:
            return norm(m.group(1).split(u":")[0])
    return norm(d)


def problem(t, d, y, this_year):
    if not isinstance(t, str) or len(t) < 3:
        return "no text"
    if len(t) > MAX_T:
        return "text longer than %d" % MAX_T
    if d is not None and (not isinstance(d, str) or len(d) > MAX_D):
        return "second line longer than %d" % MAX_D
    if isinstance(y, bool) or not isinstance(y, int) or y < MIN_YEAR or y > this_year:
        return "bad year %r" % (y,)
    both = t + u" " + (d or u"")
    if re.search(r"\d{4}", both):
        return "4-digit number in the text"
    if re.search(r"(^|\D)%d(\D|$)" % y, both):
        return "the year is in the text"
    if not _CYR.search(both):
        return "no Russian text"
    if BLOCK.search(both):
        return "family filter"
    return None


def load(files):
    rows = []
    for fn in files:
        with open(fn, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            data = data.get("items") or data.get("events") or []
        for r in data:
            if isinstance(r, dict):
                rows.append((os.path.basename(fn), r))
    return rows


def build(files, this_year):
    kept, dropped = [], []
    seen_text = {}
    for fn, r in load(files):
        t = re.sub(r"\s+", " ", str(r.get("t") or "")).strip()
        d = r.get("d")
        d = re.sub(r"\s+", " ", d).strip() if isinstance(d, str) and d.strip() else None
        y = r.get("y")
        if isinstance(y, str) and re.match(r"^\d{4}$", y.strip()):
            y = int(y)
        if t in SKIP:
            dropped.append((fn, t, y, "skipped: " + SKIP[t]))
            continue
        t = FIX.get(t, t)
        why = problem(t, d, y, this_year)
        if why:
            dropped.append((fn, t, y, why))
            continue
        key = norm(t + u" " + (d or u""))
        if key in seen_text or norm(t) in seen_text:
            dropped.append((fn, t, y, "duplicate text"))
            continue
        show = show_of(t, d)
        ws = words(t) - words(show)               # what the card says beyond the show's name
        dup = None
        for k in kept:
            if k["y"] == y and show and k["show"] == show:
                inter = len(ws & k["words"])
                if (not ws and not k["words"]) or (inter and inter >= 0.5 * min(len(ws), len(k["words"]))):
                    dup = k
                    break
        if dup:
            dropped.append((fn, t, y, "same show and year as «%s»" % dup["t"]))
            continue
        seen_text[key] = seen_text[norm(t)] = True
        kept.append({"t": t, "d": d, "y": y, "show": show, "words": ws, "file": fn})
    kept.sort(key=lambda k: (k["y"], norm(k["t"])))
    return kept, dropped


def main():
    check_only = "--check" in sys.argv
    files = sorted(os.path.join(HERE, f) for f in os.listdir(HERE) if re.match(r"^reality_.*\.json$", f))
    this_year = time.localtime().tm_year
    kept, dropped = build(files, this_year)
    years = {}
    for k in kept:
        years[k["y"]] = years.get(k["y"], 0) + 1
    print("files: %s" % (", ".join(os.path.basename(f) for f in files) or "none"))
    print("kept %d cards, %d distinct years, %d dropped" % (len(kept), len(years), len(dropped)))
    print("per year: " + ", ".join("%d:%d" % (y, years[y]) for y in sorted(years)))
    for fn, t, y, why in dropped:
        print("  dropped [%s] %s (%s): %s" % (fn, t, y, why))
    if check_only:
        return 0
    rows = []
    for k in kept:
        rows.append([k["t"], k["y"]] + ([k["d"]] if k["d"] else []))
    body = ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(u"/* Хронология — зал «Русские реалити». СГЕНЕРИРОВАНО tools/build_reality.py из tools/reality_*.json,\n"
                u"   руками не править (правки текста — в FIX внутри build_reality.py). Строка: [текст, год, вторая строка?]. */\n")
        f.write(u"var TIMELINE_REALITY = [\n%s\n];\n" % body)
    print("written %s" % OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
