#!/usr/bin/env python3
"""The content pack `quiz_questions` against canned SPARQL results (the real Wikidata service is not
reachable from the development machine). Uses the hub's own --build-pack CLI, so the real ctx.sparql
flattening, validate() and the serialisation are exercised.

    python3 tests/test_pack.py
"""
import importlib.util, json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import ROOT, FAMILY, check, summary
import fake_wikidata as fw

TMP = tempfile.mkdtemp(prefix="quiz-pack-")


def build(out, env_extra=None, min_items="20"):
    env = dict(os.environ, QUIZ_PACK_MIN_ITEMS=min_items)
    env.update(env_extra or {})
    return subprocess.run([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--packs-dir", os.path.join(ROOT, "packs"),
                           "--data-dir", os.path.join(TMP, "data"), "--build-pack", "quiz_questions", "--out", out,
                           "--sparql-url", URL, "--fetch-interval", "0", "--fetch-retries", "0"],
                          capture_output=True, text=True, env=env)


srv, URL = fw.start()
os.environ["QUIZ_PACK_MIN_ITEMS"] = "20"
spec = importlib.util.spec_from_file_location("quiz_pack", os.path.join(ROOT, "packs", "quiz_questions.py"))
pack = importlib.util.module_from_spec(spec); spec.loader.exec_module(pack)

print("[1] build through the hub CLI against the fake endpoint")
out = os.path.join(TMP, "q.json")
r = build(out)
print("     " + "\n     ".join(r.stdout.strip().splitlines()[:14]))
check(r.returncode == 0, "build + validate succeed (exit 0)", r.stdout[-600:] + r.stderr[-600:])
data = json.load(open(out, encoding="utf-8"))
items = data["items"]
by = {it["id"]: it for it in items}
check(data["version"] == 1 and isinstance(items, list), "shape: {version: 1, items: [...]}")
check(len(fw.Handler.seen) == 7, "one query per template (7)", len(fw.Handler.seen))
check(pack.validate(data) == [], "validate() finds no problems in the built pack")
counts = data["counts"]
print("     counts:", counts)
check(all(k in counts for k in ("cap", "author", "director", "year", "elem", "opera", "painting", "site")), "every template produced questions", counts)

print("[2] ambiguous and broken facts are rejected")
check("cap:Q258" not in by, "country with two capitals is not asked")
check("cap:Q9999" not in by, "item whose label is a bare Q-id is dropped")
check("author:Q13" not in by, "book with two authors is not asked")
check("author:Q14" not in by, "title without a Russian label is dropped")
check("author:Q15" not in by and "painting:Q409" not in by and "site:Q510" not in by, "titles that give the answer away are dropped")
check("director:Q83495" not in by and "year:Q83495" not in by, "film with two directors is not asked")
check("director:Q777001" not in by and "director:Q777002" not in by, "twin titles (same title, same year) are dropped")
check("site:Q509" not in by, "landmark in two countries is not asked")
check("elem:Q99999" not in by, "element without a Russian name is dropped")
check(by["year:Q1142292"]["answer"] == 1968, "several dates: the earliest year is used", by.get("year:Q1142292"))
check("author:Q7" in by, "a title made of digits («1984») is accepted")

print("[3] every question is well formed")
ok = True
for it in items:
    if it["type"] == "choice":
        o = it["options"]
        ok = ok and len(o) == 4 and len(set(x.lower() for x in o)) == 4 and 0 <= it["correct"] <= 3
    else:
        ok = ok and it["min"] <= it["answer"] <= it["max"]
    ok = ok and it["category"] in pack.CATEGORIES and it["difficulty"] in (1, 2, 3)
check(ok, "4 distinct options, a valid correct index, known category, difficulty 1..3")
q = by["cap:Q142"]
check(q["options"][q["correct"]] == "Париж" and "Франция" in q["text"], "capital question is right", q)
europe = {"Берлин", "Рим", "Мадрид", "Варшава", "Рига"}
check(set(q["options"]) - {"Париж"} <= europe, "wrong capitals come from the same continent", q["options"])
q = by["author:Q1"]
check(q["options"][q["correct"]] == "Лев Толстой", "author question is right")
born = {a[3]: a[5] for a in fw.AUTHORS}
check(all(abs(born[o] - 1828) <= 80 for o in q["options"]), "wrong authors are contemporaries (closest years of birth)", q["options"])
q = by["director:Q44578"]
check("«Титаник» (1997)" in q["text"] and q["options"][q["correct"]] == "Джеймс Кэмерон", "director question carries the year", q["text"])
q = by["year:Q47703"]
check(q["type"] == "number" and q["answer"] == 1972 and "Коппола" in q["text"], "film year is a number question", q)
q = by["elem:Q897"]
check("Au" in q["text"] and q["options"][q["correct"]] == "Золото", "element question is right and capitalised", q)
check(all(o[0].isupper() for o in q["options"]), "element names are capitalised")
right_elsewhere = [it for it in items if it["type"] == "choice" and it["options"].count(it["options"][it["correct"]]) != 1]
check(not right_elsewhere, "the correct answer appears exactly once among the options")
r2 = build(os.path.join(TMP, "q2.json"))
check(json.load(open(os.path.join(TMP, "q2.json"), encoding="utf-8"))["items"] == items, "a rebuild from the same facts gives identical questions (stable options)")

print("[4] validate() catches what must never reach the TV")
def problems(mutate):
    d = json.loads(json.dumps(data)); mutate(d["items"]); return pack.validate(d)
base = len(pack.validate(data))
def m_dup(its): its[0]["options"][1] = its[0]["options"][0]
def m_idx(its): its[0]["correct"] = 4
def m_qid(its): its[0]["options"][(its[0]["correct"] + 1) % 4] = "Q12345"
def m_lat(its): its[0]["options"][(its[0]["correct"] + 1) % 4] = "Paris"
def m_amb(its):
    twin = json.loads(json.dumps(its[0])); twin["id"] = "cap:Qtwin"; twin["correct"] = (twin["correct"] + 1) % 4; its.append(twin)
def m_cat(its): its[0]["category"] = "politics"
def m_num(its):
    n = [x for x in its if x["type"] == "number"][0]; n["answer"] = 3000
def m_id(its): its[1]["id"] = its[0]["id"]
for name, fn in [("equal options", m_dup), ("correct index out of range", m_idx), ("Q-id as an option", m_qid), ("non-Russian option", m_lat),
                 ("same text with two different answers", m_amb), ("unknown category", m_cat), ("number outside its range", m_num), ("duplicate id", m_id)]:
    check(len(problems(fn)) > base, "validate() rejects: " + name)
check(pack.validate({"version": 2, "items": []}) != [], "validate() rejects a wrong version")

print("[5] a failing template does not lose the others; too few questions fail the build")
fw.Handler.fail = {"wdt:P86"}
r3 = build(os.path.join(TMP, "q3.json"))
d3 = json.load(open(os.path.join(TMP, "q3.json"), encoding="utf-8")) if r3.returncode == 0 else {}
check(r3.returncode == 0 and d3.get("failed") == ["opera"] and "opera" not in d3.get("counts", {}), "one broken query: the pack is built without that template", r3.stdout[-400:])
fw.Handler.fail = set()
r4 = build(os.path.join(TMP, "q4.json"), min_items="5000")
check(r4.returncode == 1, "fewer questions than MIN_ITEMS -> exit 1, the hub keeps the previous copy", r4.stdout[-300:])

print("[6] the bundled set has exactly the same shape and passes the same validator")
src = open(os.path.join(ROOT, "src", "questions.js"), encoding="utf-8").read()
bundled = json.loads(src[src.index("{"):src.rindex("}") + 1])
probs = [p for p in pack._problems(bundled["items"], russian_only=False)]
check(bundled["version"] == data["version"], "same version")
check(not probs, "bundled questions pass the pack's own item checks", probs[:5])
keys_c = set(k for it in items if it["type"] == "choice" for k in it)
keys_b = set(k for it in bundled["items"] if it["type"] == "choice" for k in it)
check(keys_c <= keys_b | {"explanation"} and keys_b <= keys_c | {"explanation"}, "choice items have the same fields", (keys_c, keys_b))
keys_c = set(k for it in items if it["type"] == "number" for k in it)
keys_b = set(k for it in bundled["items"] if it["type"] == "number" for k in it)
check(keys_c <= keys_b | {"explanation"} and keys_b <= keys_c | {"explanation"}, "number items have the same fields", (keys_c, keys_b))
n_choice = sum(1 for it in bundled["items"] if it["type"] == "choice")
check(n_choice >= 200, "bundled: at least 200 choice questions (%d)" % n_choice)
cats = set(it["category"] for it in bundled["items"])
check(cats == set(pack.CATEGORIES), "bundled: all %d categories present (11 + the seasonal «newyear»)" % len(pack.CATEGORIES))
check(set(it["difficulty"] for it in bundled["items"]) == {1, 2, 3}, "bundled: three difficulty levels")
srv.shutdown()
sys.exit(summary())
