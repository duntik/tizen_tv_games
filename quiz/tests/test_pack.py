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

print("[5b] English questions from the English labels of the same facts (items_en)")
import re as _re
ien = data.get("items_en") or []
eby = {it["id"]: it for it in ien}
check(len(ien) >= 40, "English questions built: %d" % len(ien), data.get("counts_en"))
check(not [p for p in pack._problems(ien, lang="en")], "English items pass the English checks")
check(not any(_re.search("[А-Яа-яЁё]", it["text"] + " ".join(it.get("options", []))) for it in ien), "no Cyrillic in English questions")
fr = eby.get("cap:Q142")
check(fr and fr["text"] == "What is the capital of France?" and fr["options"][fr["correct"]] == "Paris", "English capital question", fr)
check("cap:Q258" not in eby and "cap:Q9999" not in eby, "English: two capitals / Q-id label rejected as in Russian")
check(all(not it["id"].split(":")[1].endswith("7") or it["id"].split(":")[1] in fw.REAL_EN for it in ien if it["id"].startswith(("cap:", "author:"))), "facts without an English label are not asked in English")
check(any(it["type"] == "number" and it["unit"] == "year" for it in ien), "English year questions (unit «year»)")
junk_en = [dict(fr, text="Столица?"), dict(fr, id="x1", options=["Париж", "Lyon", "Nice", "Lille"])]
check(len(pack._problems(junk_en, lang="en")) == 2, "English checks catch Cyrillic text and options")

def ipack_extra():
    spec_i = importlib.util.spec_from_file_location("quiz_images_x", os.path.join(ROOT, "packs", "quiz_images.py"))
    m = importlib.util.module_from_spec(spec_i); spec_i.loader.exec_module(m)
    return m.EXTRA_CATEGORIES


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
check(cats == set(pack.CATEGORIES), "bundled: all %d categories present (11 + the seasonal «newyear» + the category files)" % len(pack.CATEGORIES), sorted(cats ^ set(pack.CATEGORIES)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_cats
file_cats = set(c["id"] for c in build_cats.read_all()[0] if not c["builtin"])
check(file_cats == set(pack.EXTRA_CATEGORIES) == set(ipack_extra()), "the packs know every category of questions/*.txt", sorted(file_cats ^ set(pack.EXTRA_CATEGORIES)))
check(set(it["difficulty"] for it in bundled["items"]) == {1, 2, 3}, "bundled: three difficulty levels")
srv.shutdown()

# ============================================================== the picture pack quiz_images (0.3.0)
import fake_commons as fc
isrv, ISPARQL, IAPI = fc.start()
spec2 = importlib.util.spec_from_file_location("quiz_images", os.path.join(ROOT, "packs", "quiz_images.py"))
ipack = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(ipack)


def ibuild(out, min_items="10"):
    return subprocess.run([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--packs-dir", os.path.join(ROOT, "packs"),
                           "--data-dir", os.path.join(TMP, "idata"), "--build-pack", "quiz_images", "--out", out,
                           "--sparql-url", ISPARQL, "--commons-api-url", IAPI, "--fetch-interval", "0", "--fetch-retries", "0"],
                          capture_output=True, text=True, env=dict(os.environ, QUIZ_IMAGES_MIN_ITEMS=min_items))


print("[7] picture pack: Wikidata (fake) + Commons API (fake) through the hub CLI")
ipack.MIN_ITEMS = 10
iout = os.path.join(TMP, "img.json")
r = ibuild(iout)
print("     " + "\n     ".join(r.stdout.strip().splitlines()[:22]))
check(r.returncode == 0, "picture pack builds and validates (exit 0)", r.stdout[-800:] + r.stderr[-400:])
idata = json.load(open(iout, encoding="utf-8"))
its = idata["items"]; iby = {it["id"]: it for it in its}
check(idata["version"] == 1 and its, "shape {version: 1, items: [...]}")
check(ipack.validate(idata) == [], "validate() finds nothing in the built pack")
check(len(fc.Handler.seen) == len(ipack.TEMPLATES), "one SPARQL query per template (%d)" % len(ipack.TEMPLATES), len(fc.Handler.seen))
check(all(len(p.get("titles", [""])[0].split("|")) <= 50 for p in fc.Handler.api), "Commons API asked for at most 50 files per request")
check(all("extmetadata" in p.get("iiprop", [""])[0] and "LicenseShortName" in p.get("iiextmetadatafilter", [""])[0] for p in fc.Handler.api),
      "Commons API asked for extmetadata (licence, author)")
keys = set(k.split(":")[1] for k in iby)
check(keys >= {"lm", "lmc", "an", "bd", "pa", "pt", "dog", "cat", "mt", "mi", "tc", "dish"}, "every template produced questions", sorted(keys))

print("[7b] picture pack in English (items_en)")
iten = idata.get("items_en") or []
check(len(iten) >= 10 and not ipack._problems(iten, "en"), "English picture questions: %d, well formed" % len(iten), idata.get("counts_en"))
check(not any(_re.search("[А-Яа-яЁё]", it["text"] + " ".join(it["options"])) for it in iten), "English picture questions: no Cyrillic")
eif = [it for it in iten if it["id"] == "img:lm:Q243"]
check(eif and eif[0]["text"] == "What is this landmark?" and eif[0]["options"][eif[0]["correct"]] == "Eiffel Tower", "English landmark question", eif[:1])
check(all(it["image"]["licence"] != "общественное достояние" for it in iten), "English licence names (public domain)")
check(not any(it["id"].endswith((":Q151047", ":Q99003")) for it in iten), "English family filter (Venus, tick)")

print("[8] picture pack: licences, attribution, family filter, ambiguity")
check("img:lm:Q131444" not in iby, "a non-free (fair use) file is skipped")
check("img:lm:Q99001" not in iby, "CC BY-SA without an author is skipped")
check("img:lm:Q99002" not in iby, "a file with Restrictions (trademark) is skipped")
check("img:bd:Q2826" not in iby, "an NC licence is skipped")
check("img:an:Q99004" not in iby, "a too small picture is skipped")
check("img:an:Q99003" not in iby, "family filter: an unpleasant label is skipped")
check("img:pa:Q151047" not in iby and "img:pt:Q151047" not in iby, "family filter: a painting with «Венера» in the title is skipped")
check("img:an:Q15978631" not in iby, "humans are never «что за животное»")
check("img:pa:Q4236813" not in iby, "a painting with two painters is not asked «Кто автор?»")
check(not any(k.startswith("img:dog:") and iby[k]["options"][iby[k]["correct"]] == "Пудель" for k in iby), "two breeds with the same label are both dropped")
q = iby["img:lm:Q243"]
check(q["options"][q["correct"]] == "Эйфелева башня" and q["image"]["file"] == "Tour Eiffel.jpg", "landmark: right answer and the Commons file name", q)
check(q["image"]["licence"] == "CC BY-SA 3.0" and q["image"]["author"] == "Фотограф & Ко", "licence + author from extmetadata (HTML stripped)", q["image"])
q = iby["img:lmc:Q243"]
check(q["options"][q["correct"]] == "Франция" and "стране" in q["text"], "«В какой стране?» variant", q)
q = iby["img:pa:Q12418"]
check(q["options"][q["correct"]] == "Леонардо да Винчи" and q["image"]["licence"] == "общественное достояние", "painting: painter + public domain", q)
q = iby["img:tc:Q211637"]
planes = {"Конкорд", "Airbus A380", "Ту-144"}
check(q["category"] == "tech" and set(q["options"]) - {"Boeing 747"} <= planes, "technology: a plane among planes (same class first)", q["options"])
check(iby["img:bd:Q25488"]["image"]["licence"] == "CC0" and iby["img:bd:Q25488"]["image"]["author"] == "", "CC0 without an author is fine")
check(all(it["image"]["kind"] == "photo" and it["fx"] for it in its), "every item is a photo with reveal effects")
check(all(it["category"] in ipack.CATEGORIES and it["difficulty"] in (1, 2, 3) for it in its), "known categories, difficulty 1..3")
check(set(i["difficulty"] for i in its if i["id"].startswith("img:lm:")) == {1, 2, 3}, "difficulty by sitelinks rank in thirds")
r2 = ibuild(os.path.join(TMP, "img2.json"))
check(json.load(open(os.path.join(TMP, "img2.json"), encoding="utf-8"))["items"] == its, "a rebuild gives identical questions")
for a, ok in [("Public domain", True), ("CC0", True), ("CC BY 4.0", True), ("CC BY-SA 3.0 de", True), ("CC BY-SA 2.5", True),
              ("CC BY-NC 2.0", False), ("CC BY-ND 4.0", False), ("GFDL", False), ("FAL", False), ("Fair use", False), ("", False)]:
    res = ipack.licence_of({"LicenseShortName": {"value": a}, "Artist": {"value": "X"}})
    check(bool(res) == ok, "licence %r is %s" % (a, "accepted" if ok else "refused"))

print("[9] picture pack: validate() and failures")
def iproblems(mutate):
    d = json.loads(json.dumps(idata)); mutate(d["items"]); return ipack.validate(d)
def m_nc(x): x[0]["image"]["licence"] = "CC BY-NC 4.0"
def m_noauthor(x): x[0]["image"]["author"] = ""; x[0]["image"]["licence"] = "CC BY 4.0"
def m_path(x): x[0]["image"]["file"] = "../etc/passwd"
def m_fx(x): x[0]["fx"] = ["blur"]
def m_text(x): x[0]["text"] = "Что-то новое?"
def m_fam(x): x[0]["options"][(x[0]["correct"] + 1) % 4] = "Казнь стрельцов"
for name, fn in [("NC licence", m_nc), ("CC BY without an author", m_noauthor), ("a path instead of a file name", m_path),
                 ("unknown effect", m_fx), ("unknown question text", m_text), ("family filter in an option", m_fam)]:
    check(len(iproblems(fn)) > 0, "validate() rejects: " + name)
fc.Handler.fail = {"wd:Q39367"}
r3 = ibuild(os.path.join(TMP, "img3.json"))
d3 = json.load(open(os.path.join(TMP, "img3.json"), encoding="utf-8")) if r3.returncode == 0 else {}
check(r3.returncode == 0 and d3.get("failed") == ["dog"], "one broken query (dogs): built without that template", r3.stdout[-300:])
fc.Handler.fail = set()
check(ibuild(os.path.join(TMP, "img4.json"), min_items="5000").returncode == 1, "too few pictures -> exit 1 (the hub keeps the previous copy)")

print("[10] bundled pictures and round content are well formed")
src = open(os.path.join(ROOT, "src", "images.js"), encoding="utf-8").read()
bim = json.loads(src[src.index("{"):src.rindex("}") + 1])["items"]
kinds = {}
for it in bim:
    kinds[it["image"]["kind"]] = kinds.get(it["image"]["kind"], 0) + 1
check(len(bim) >= 100 and kinds.get("flag", 0) >= 50 and kinds.get("svg", 0) >= 50, "bundled pictures: %d (%s)" % (len(bim), kinds))
okb = all(len(it["options"]) == 4 and len(set(it["options"])) == 4 and 0 <= it["correct"] <= 3 and it["type"] == "image" for it in bim)
check(okb, "bundled pictures: 4 distinct options, a valid index")
check(all(os.path.isfile(os.path.join(ROOT, "src", it["image"]["src"])) for it in bim if it["image"]["kind"] == "flag"), "every flag file is in the package")
check(os.path.isfile(os.path.join(ROOT, "src", "img", "flags", "LICENSE-flag-icons.txt")), "flag-icons licence is shipped")
check(all("<script" not in it["image"].get("svg", "") for it in bim), "inline SVGs carry no scripts")
src = open(os.path.join(ROOT, "src", "extra.js"), encoding="utf-8").read()
ex = json.loads(src[src.index("{"):src.rindex("}") + 1])
need = {"tf": 120, "order": 60, "odd": 40, "clues": 40, "multi": 40, "letters": 40}
check(all(len(ex[k]) >= v for k, v in need.items()), "round content: %s" % {k: len(ex[k]) for k in need})
check(all(isinstance(t["truth"], bool) for t in ex["tf"]) and 0.3 < sum(t["truth"] for t in ex["tf"]) / len(ex["tf"]) < 0.7, "«Правда или ложь»: both answers are common")
check(all(len(o["items"]) == 4 and len(o["values"]) == 4 for o in ex["order"]), "«По порядку»: 4 items with values")
check(all(2 <= len(m["correct"]) <= 4 and len(m["options"]) == 6 for m in ex["multi"]), "«Несколько верных»: 6 options, 2–4 right")
check(all(len(c["clues"]) == 3 for c in ex["clues"]), "«По подсказкам»: three clues")
print("[11] the English bundled set")
src = open(os.path.join(ROOT, "src", "questions-en.js"), encoding="utf-8").read()
ben = json.loads(src[src.index("{"):src.rindex("}") + 1])["items"]
check(not pack._problems(ben, lang="en"), "English bundled questions pass the pack's English checks", pack._problems(ben, lang="en")[:3])
check(sum(1 for it in ben if it["type"] == "choice") >= 250 and set(it["category"] for it in ben) == set(pack.CATEGORIES), "English bundled: 250+ choice questions in every category")
check(not set(it["id"] for it in ben) & set(it["id"] for it in bundled["items"]), "English and Russian ids never collide")
src = open(os.path.join(ROOT, "src", "extra-en.js"), encoding="utf-8").read()
exe = json.loads(src[src.index("{"):src.rindex("}") + 1])
check(all(len(exe[k]) >= 15 for k in ("tf", "order", "odd", "clues", "multi", "letters")), "English round content: %s" % {k: len(exe[k]) for k in need})
check(not _re.search("[А-Яа-яЁё]", json.dumps(exe, ensure_ascii=False) + json.dumps(ben, ensure_ascii=False)), "no Cyrillic in the English bundled files")
check(sum(1 for it in bim if it.get("en")) >= 120 and all(len(it["en"]["options"]) == 4 and not _re.search("[А-Яа-яЁё]", it["en"]["text"] + "".join(it["en"]["options"])) for it in bim if it.get("en")),
      "bundled pictures carry English text and options (%d)" % sum(1 for it in bim if it.get("en")))
fl = [it for it in bim if it["id"] == "if-fr"][0]
check(fl["en"]["options"][fl["correct"]] == "France", "the English flag options keep the right answer at the same place")
isrv.shutdown()
sys.exit(summary())
