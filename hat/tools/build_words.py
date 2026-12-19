#!/usr/bin/env python3
"""Build src/words.js from the hand-curated lists in tools/wordsrc/*.txt.

    python3 tools/build_words.py [path/to/nouns.csv]

Each word is checked against the openrussian.org noun list (Badestrand/russian-dictionary,
CC BY-SA 4.0), whose rows are ordered by frequency: the row number is used as the frequency rank.
Without the CSV the script still builds, using the ranks remembered in tools/ranks.json.
"""
import csv, json, re, sys, hashlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "wordsrc"
OUT = HERE.parent / "src" / "words.js"
RANKS = HERE / "ranks.json"

SETS = [  # id, kind, title, note, max frequency rank allowed without a warning
    ("easy", "level", "Лёгкие", "Обычные предметы — подойдёт для разминки и для детей постарше", 9000),
    ("medium", "level", "Средние", "Явления, события и понятия из жизни", 12000),
    ("hard", "level", "Сложные", "Отвлечённые понятия — придётся подумать", 30000),
    ("kino", "theme", "Кино", "Съёмки, жанры и герои", 99999),
    ("food", "theme", "Еда", "Блюда, продукты и кухня", 99999),
    ("animals", "theme", "Животные", "Звери, птицы, рыбы, насекомые", 99999),
    ("jobs", "theme", "Профессии", "Кем можно работать", 99999),
    ("travel", "theme", "Путешествия", "Дорога, отдых, приключения", 99999),
    ("kids", "theme", "Детский", "Простые слова для игры с детьми", 99999),
    # seasonal set: shown by the game only around New Year (1 Dec – 15 Jan, or forced in the settings).
    # Its source file has ONE entry per line; entries keep their capital letters (names, film titles) and may be
    # short phrases (up to 4 words) with a hyphen, comma or «!». They are not looked up in the dictionary.
    ("newyear", "season", "Новогодний", "Зима, ёлка, Дед Мороз, Санта-Клаус и праздничные фильмы", 99999),
]
WORD = re.compile(r"^[а-яё]+(-[а-яё]+)?( [а-яё]+(-[а-яё]+)?)?$")
PHRASE = re.compile(r"^[А-ЯЁа-яё]+(-[А-ЯЁа-яё]+)?,?( [А-ЯЁа-яё]+(-[А-ЯЁа-яё]+)?,?){0,3}!?$")


def season_set(sid):
    """Entries of a seasonal set: one per line, case kept; duplicates (ignoring case) are problems."""
    words, seen, problems = [], {}, []
    for n, line in enumerate((SRC / (sid + ".txt")).read_text(encoding="utf-8").splitlines(), 1):
        w = " ".join(line.split())
        if not w or w.startswith("#"):
            continue
        key = w.lower().replace("ё", "е")
        if key in seen:
            problems.append("%s: duplicate %r (lines %d and %d)" % (sid, w, seen[key], n))
            continue
        seen[key] = n
        if not PHRASE.match(w) or len(w) > 30 or w.endswith(","):
            problems.append("%s: bad entry %r (line %d)" % (sid, w, n))
            continue
        words.append(w)
    return words, problems


def load_ranks(path):
    csv.field_size_limit(10 ** 9)
    ranks = {}
    with open(path, encoding="utf-8", newline="") as f:
        r = csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE)
        next(r)
        for i, row in enumerate(r):
            w = row[0].strip().lower() if row else ""
            if w and w not in ranks:
                ranks[w] = i + 1
    return ranks


def main():
    ranks_all = load_ranks(sys.argv[1]) if len(sys.argv) > 1 else None
    remembered = json.loads(RANKS.read_text(encoding="utf-8")) if RANKS.exists() else {}
    used_ranks = {}
    sets, problems, level_seen = [], [], {}
    for sid, kind, title, note, max_rank in SETS:
        if kind == "season":
            words, probs = season_set(sid)
            problems.extend(probs)
            phrases = sum(1 for w in words if " " in w)
            print("%-8s %4d entries (%d phrases, %d with a capital letter), not looked up in the dictionary" % (
                sid, len(words), phrases, sum(1 for w in words if w != w.lower())))
            sets.append({"id": sid, "kind": kind, "title": title, "note": note, "words": words})
            continue
        words, seen = [], set()
        for line in (SRC / (sid + ".txt")).read_text(encoding="utf-8").splitlines():
            if line.startswith("#"):
                continue
            for tok in line.split():
                w = tok.replace("_", " ").lower()
                if w in seen:
                    continue
                seen.add(w)
                if not WORD.match(w) or len(w) > 22:
                    problems.append("%s: bad token %r" % (sid, w))
                    continue
                if kind == "level" and w in level_seen:
                    continue            # a word belongs to the first (easiest) level that lists it
                if kind == "level":
                    level_seen[w] = sid
                rank = (ranks_all.get(w) if ranks_all is not None else remembered.get(w))
                if rank:
                    used_ranks[w] = rank
                words.append(w)
        missing = [w for w in words if w not in used_ranks and " " not in w and "-" not in w]
        rare = [w for w in words if used_ranks.get(w, 0) > max_rank]
        rs = sorted(used_ranks[w] for w in words if w in used_ranks)
        print("%-8s %4d words, median rank %s, not in dictionary: %d, rarer than %d: %d" % (
            sid, len(words), rs[len(rs) // 2] if rs else "-", len(missing), max_rank, len(rare)))
        if missing:
            print("   not in dictionary:", " ".join(missing))
        if rare:
            print("   rare:", " ".join("%s(%d)" % (w, used_ranks[w]) for w in rare))
        sets.append({"id": sid, "kind": kind, "title": title, "note": note, "words": words})
    for p in problems:
        print("PROBLEM", p)
    if ranks_all is not None:
        RANKS.write_text(json.dumps(used_ranks, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    data = {"version": 1, "sets": sets}
    total = len(set(w for s in sets for w in s["words"]))
    head = ("/* Word sets for «Шляпа». Generated by tools/build_words.py from tools/wordsrc/*.txt - edit those.\n"
            " * Hand-curated; checked and frequency-ranked against the openrussian.org noun list\n"
            " * (github.com/Badestrand/russian-dictionary, CC BY-SA 4.0). This file: CC BY-SA 4.0.\n"
            " * Shape = the hub pack `hat_words` (version 1): {version, sets:[{id, kind, title, note, words}]}.\n"
            " * %d sets, %d distinct words. */\n" % (len(sets), total))
    body = "var HAT_WORDS = {\n  \"version\": 1,\n  \"sets\": [\n" + ",\n".join(
        "    " + json.dumps(s, ensure_ascii=False) for s in sets) + "\n  ]\n};\n"
    OUT.write_text(head + body, encoding="utf-8")
    print("written %s: %d sets, %d distinct words, %d bytes" % (OUT, len(sets), total, OUT.stat().st_size))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
