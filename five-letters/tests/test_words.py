#!/usr/bin/env python3
"""Word lists of every length (1.2.0), checked from the files the TV loads (src/words-*.js) and their sources.

    python3 tests/test_words.py

Per language and length: the right number of letters and the right alphabet, no duplicates (Russian: after ё -> е),
every answer is an allowed guess, the allowed list is bigger than the answer list, no names of the blocklists and
no obscene roots among the guesses, the generated files match tools/words/len/*.txt, and the five-letter lists
(the daily word depends on them) are exactly what they were before 1.2.0.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import curation as C5          # noqa: E402
import curation_len as C       # noqa: E402

results = []


def check(cond, label):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label, flush=True)


def js_json(path, var):
    s = path.read_text(encoding="utf-8")
    i = s.index(var)
    j = s.index("{", i)
    return json.loads(s[j:s.rindex("}") + 1])


def words(p):
    return [l.strip() for l in p.read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")]


def norm(w):
    return w.replace("ё", "е")


MIN_ANSWERS = {4: 600, 6: 900, 7: 900, 8: 850}
ALPHA = {"ru": "[а-яё]", "en": "[a-z]"}
RUDE_EN = ["fuck", "shit", "cunt", "twat", "wank", "nigger", "faggot", "whore", "bitch", "dildo", "rapist", "bastard"]


def main():
    data = {"ru": js_json(ROOT / "src" / "words-len-ru.js", "FIVE_LEN.ru"), "en": js_json(ROOT / "src" / "words-len-en.js", "FIVE_LEN.en")}
    for lang in ("ru", "en"):
        check(sorted(data[lang]) == ["4", "6", "7", "8"], "%s: lists for 4, 6, 7 and 8 letters" % lang)
        for n in (4, 6, 7, 8):
            d = data[lang][str(n)]
            ans, packed = d["answers"], d["packed"]
            rx = re.compile("^%s{%d}$" % (ALPHA[lang], n))
            guesses = [packed[i:i + n] for i in range(0, len(packed), n)]
            gs = set(guesses)
            tag = "%s %d letters" % (lang, n)
            check(len(packed) % n == 0 and all(rx.match(g) and "ё" not in g for g in guesses), tag + ": every allowed guess has %d letters (%d guesses)" % (n, len(gs)))
            check(len(gs) == len(guesses), tag + ": no duplicate guesses")
            check(all(rx.match(w) for w in ans), tag + ": every answer has %d letters of the right alphabet" % n)
            check(len(set(map(norm, ans))) == len(ans), tag + ": no duplicate answers (ё = е)")
            check(all(norm(w) in gs for w in ans), tag + ": answers ⊂ allowed guesses")
            check(len(ans) >= MIN_ANSWERS[n] and len(gs) >= 2 * len(ans), tag + ": %d answers, %d allowed" % (len(ans), len(gs)))
            removed = set(map(norm, C.REMOVE.get((lang, n), [])))
            check(not (removed & set(map(norm, ans))), tag + ": nothing from the hand-made REMOVE list is an answer")
            src_a = words(ROOT / "tools" / "words" / "len" / ("%s-%d-answers.txt" % (lang, n)))
            src_g = set(norm(w) for w in words(ROOT / "tools" / "words" / "len" / ("%s-%d-guesses.txt" % (lang, n))))
            check(src_a == ans and (src_g | set(map(norm, ans))) == gs, tag + ": src/words-len-%s.js matches tools/words/len/ (run tools/make_data_len.py)" % lang)
            if lang == "ru":
                bad = [g for g in gs if g not in C.RU_ROOT_OK and any(r in g for r in C5.BLOCK_GUESSES_ROOTS)]
                check(not bad, tag + ": no obscene roots among the guesses %s" % bad[:5])
                check(all(w not in C.EN_FUNCTION for w in ans), tag + ": sanity")
            else:
                check(not any(w in gs for w in RUDE_EN), tag + ": rude words are not accepted")
                check(not any(w in C.EN_FUNCTION for w in ans), tag + ": no grammatical words (pronouns, adverbs…) among the answers")
    check("небо" in data["ru"]["4"]["answers"] and "нёбо" not in data["ru"]["4"]["answers"], "ru 4: «небо» (sky), not «нёбо» (palate)")
    check("команда" in data["ru"]["7"]["answers"] and "жидкость" in data["ru"]["8"]["answers"], "ru: words that contain a blocked root by accident are kept (команда, жидкость)")

    # the five-letter lists are untouched: the daily sequence depends on them
    ans5 = re.search(r'words: "([^"]*)"', (ROOT / "src" / "words-answers.js").read_text(encoding="utf-8")).group(1).split(" ")
    en5 = js_json(ROOT / "src" / "words-en.js", "FIVE_EN")["answers"]
    check(len(ans5) == 1309 and hashlib.sha1(" ".join(ans5).encode()).hexdigest()[:12] == "%s" % FIVE_RU, "ru 5 letters: the 1309 answers of 1.1 in the same order")
    check(len(en5) == 1561 and hashlib.sha1(" ".join(en5).encode()).hexdigest()[:12] == "%s" % FIVE_EN, "en 5 letters: the 1561 answers of 1.1 in the same order")

    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    return 1 if bad else 0


FIVE_RU = "a135e548bb85"
FIVE_EN = "1706f53b0837"

if __name__ == "__main__":
    sys.exit(main())
