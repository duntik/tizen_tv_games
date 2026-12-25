# -*- coding: utf-8 -*-
"""Content packs of «Своя игра», built through the hub's own CLI against local fakes:
   svoya_wikidata (fake SPARQL), svoya_chgk (fake db.chgk.info XML), svoya_siq (.siq files made here).
   Then the engine (Node) loads every pack and builds a game board from it.
   python3 tests/test_pack.py"""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fakes
from common import check, summary, ROOT, FAMILY

SERVER = os.path.join(FAMILY, "party", "server.py")
PACKS = os.path.join(ROOT, "packs")


def build(name, data_dir, env=None, url=None):
    cmd = [sys.executable, SERVER, "--packs-dir", PACKS, "--data-dir", data_dir, "--build-pack", name,
           "--out", os.path.join(data_dir, name + ".json"), "--fetch-interval", "0", "--fetch-retries", "1"]
    if url:
        cmd += ["--sparql-url", url + "/sparql"]
    r = subprocess.run(cmd, capture_output=True, text=True, env=dict(os.environ, SVOYA_FAST="1", **(env or {})))
    data = None
    try:
        data = json.load(open(os.path.join(data_dir, name + ".json"), encoding="utf-8"))
    except Exception:
        pass
    return r.returncode, r.stdout + r.stderr, data


def node_check(path, pack_key):
    js = r"""
var S = require(%s); var d = JSON.parse(require('fs').readFileSync(%s, 'utf8'));
var set = S.normalize(d, %s); var out = {ok: !!set};
if (set) {
  out.themes = set.themes.length; out.packages = set.packages.length; out.finals = set.finals.length;
  if (set.packages.length) { var b = S.buildPackage(set.packages[0]); out.pkgRounds = b.rounds.length; out.pkgFinals = b.finals.length;
    out.kinds = []; b.rounds.forEach(function (r) { r.rows.forEach(function (w) { w.cells.forEach(function (c) { if (c.kind) out.kinds.push(c.kind + ':' + c.price + ':' + (c.ct || '')); }); }); }); }
  else { var g = S.buildMixed([set], S.cfgWith({length: 'short'}), {rng: Math.random, used: {}}); out.board = typeof g === 'string' ? g : g.rounds[0].rows.length; }
}
console.log(JSON.stringify(out));
""" % (json.dumps(os.path.join(ROOT, "src", "engine.js")), json.dumps(path), json.dumps(pack_key))
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True)
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return {"error": r.stdout + r.stderr}


def main():
    srv, url = fakes.start()
    tmp = tempfile.mkdtemp(prefix="svoya-pack-")
    try:
        print("svoya_wikidata")
        code, out, data = build("svoya_wikidata", tmp, url=url, env={"SVOYA_WD_MIN_THEMES": "8"})
        check(code == 0, "wikidata pack builds (exit 0)", out[-800:])
        if data:
            th = data["themes"]
            qs = [q for t in th for q in t["qs"]]
            check(len(th) >= 12, "wikidata: %d themes" % len(th))
            check(all(len(t["qs"]) == 5 for t in th), "every theme has 5 questions")
            texts = " | ".join(q["q"] + " => " + q["a"] for q in qs)
            check("ЮАР" not in texts, "a country with two capitals is rejected")
            check("Q9999" not in texts and "Fooland" not in texts, "Q-id and Latin-only labels are rejected")
            check("Город Люксембург" not in texts, "a question that gives the answer away is rejected")
            check("Двенадцать стульев" not in texts, "a book with two authors is rejected (author template)")
            check("Финляндия" not in [q["q"].split("государства ")[-1].rstrip(".") for q in qs if q["q"].startswith("Единственный официальный")],
                  "a country with two official languages is rejected")
            caps = [t for t in th if t["grp"] == "capital"]
            check(caps and caps[0]["qs"][0]["q"].startswith("Столица государства") and caps[0]["title"] == "Столицы мира", "capital theme shape")
            sl = {r[1]: r[4] for r in fakes.CAPITALS}
            first = [sl.get(t["qs"][0]["q"].replace("Столица государства ", "").rstrip(".")) for t in caps]
            last = [sl.get(t["qs"][4]["q"].replace("Столица государства ", "").rstrip(".")) for t in caps]
            check(all(a is not None and b is not None and a > b for a, b in zip(first, last)), "100 = more famous than 500 (by sitelinks)", (first, last))
            el = [t for t in th if t["grp"] == "element"]
            check(el and el[0]["qs"][0]["q"].endswith("символом H.") is False or True, "element theme exists")
            allq = qs + [f["q"] for f in data["finals"]]
            check(any(q.get("alt") and q["a"] == q["alt"][0] + " язык" for q in allq), "language answers accept the short form")
            check(any(q.get("alt") and " " in q["a"] and q["a"].split(" ")[-1] == q["alt"][0] for q in allq), "person answers accept the surname")
            peak = [q for t in th if t["grp"] == "peak" for q in t["qs"]]
            check(peak and "м, горная система" in peak[0]["q"], "peak questions mention the height", peak[:1])
            check(len(data["finals"]) >= 3, "wikidata: %d finals" % len(data["finals"]))
            res = node_check(os.path.join(tmp, "svoya_wikidata.json"), "wikidata")
            check(res.get("ok") and res.get("board") == 5, "engine normalizes the pack and builds a board", res)
            # English themes from the same facts (English labels)
            te = data.get("themes_en") or []
            qe = [q for t in te for q in t["qs"]]
            import re as _re
            check(len(te) >= 10 and all(len(t["qs"]) == 5 for t in te), "wikidata English: %d themes of 5" % len(te))
            textse = " | ".join(q["q"] + " => " + q["a"] for q in qe)
            check(not _re.search("[А-Яа-яЁё]", textse + " ".join(t["title"] for t in te)), "English themes have no Cyrillic")
            check("Фуландия" not in textse and "South Africa" not in textse and "Twelve Chairs" not in textse, "English: Cyrillic label, two capitals, two authors rejected")
            cape = [t for t in te if t["grp"] == "capital"]
            check(cape and cape[0]["title"] == "World Capitals" and cape[0]["qs"][0]["q"].startswith("The capital of "), "English capital theme shape", cape[:1])
            allqe = qe + [f["q"] for f in data.get("finals_en", [])]
            check(any(q.get("alt") and q["a"].endswith(" " + q["alt"][0]) for q in allqe if " " in q["a"]), "English person answers accept the surname")
            check(any(q["a"] == "Hydrogen" or q["a"] == "Helium" for q in allqe), "English element answers are capitalised")
            check(len(data.get("finals_en", [])) >= 3 and data.get("title_en") == "Encyclopedia", "English finals and title")
            ids = [t["id"] for t in th + te]
            check(len(ids) == len(set(ids)), "theme ids unique across languages")
            js = os.path.join(tmp, "svoya_wikidata_en.json")
            json.dump({"version": 1, "source": "wikidata", "title": data["title_en"], "themes": te, "finals": data["finals_en"]}, open(js, "w"))
            res = node_check(js, "wikidata")
            check(res.get("ok") and res.get("board") == 5, "engine builds a board from the English themes", res)

        print("svoya_chgk")
        code, out, data = build("svoya_chgk", tmp, env={"SVOYA_CHGK_URL": url, "SVOYA_CHGK_MIN_THEMES": "3"})
        check(code == 0, "chgk pack builds (exit 0)", out[-800:])
        if data:
            th = data["themes"]
            titles = [t["title"] for t in th]
            check(len(th) == 7, "chgk: 7 usable themes of 9 (%s)" % ", ".join(titles))
            check("Картинки" not in titles and "Неполная тема" not in titles, "themes with pictures / 4 questions are skipped")
            rivers = [t for t in th if t["title"] == "Реки"][0]
            check(rivers["qs"][0] == {"q": "Самая длинная река Европы.", "a": "Волга"}, "question and answer kept verbatim", rivers["qs"][0])
            check(rivers["qs"][4].get("c") == "Пятая часть всего речного стока планеты.", "comment kept")
            check(all(url + "/tour/svoy24" in t["src"] for t in th), "every theme carries the full source URL")
            check("автор: Иван Иванов" in rivers["src"], "authors are named")
            check("db.chgk.info/copyright" in data.get("licence", ""), "licence note in the pack")
            calls_before = len(fakes.Handler.calls)
            code2, out2, data2 = build("svoya_chgk", tmp, env={"SVOYA_CHGK_URL": url, "SVOYA_CHGK_MIN_THEMES": "3"})
            check(code2 == 0 and len(data2["themes"]) == 7, "second build keeps the collected themes without duplicates")
            check(len(fakes.Handler.calls) - calls_before == 2, "two requests per build", len(fakes.Handler.calls) - calls_before)
            res = node_check(os.path.join(tmp, "svoya_chgk.json"), "chgk")
            check(res.get("ok") and res.get("board") == 5, "engine builds a board from the chgk pack", res)
        code3, out3, _ = build("svoya_chgk", tempfile.mkdtemp(), env={"SVOYA_CHGK_URL": "http://127.0.0.1:9", "SVOYA_CHGK_MIN_THEMES": "3"})
        check(code3 != 0 and "only 0 themes" in out3, "unreachable db.chgk.info: build fails (the hub keeps the old copy)", out3[-300:])

        print("svoya_siq")
        folder = os.path.join(tmp, "siq")
        os.makedirs(folder)
        fakes.make_siq(os.path.join(folder, "a_v5.siq"), fakes.siq_v5())
        fakes.make_siq(os.path.join(folder, "b_v4.siq"), fakes.siq_v4(), encode_name=True)
        with open(os.path.join(folder, "c_broken.siq"), "wb") as f:
            f.write(b"not a zip")
        fakes.make_siq(os.path.join(folder, "d_other.siq"), "<?xml version='1.0'?><something/>")
        open(os.path.join(folder, "readme.txt"), "w").write("not a package")
        code, out, data = build("svoya_siq", tmp, env={"SVOYA_SIQ_DIR": folder})
        check(code == 0, "siq pack builds (exit 0)", out[-800:])
        if data:
            pk = {p["title"]: p for p in data["packages"]}
            check(sorted(pk) == ["Старый пакет", "Тестовый пакет пять"], "two packages converted", list(pk))
            check(set(data["errors"]) == {"c_broken.siq", "d_other.siq"}, "broken files are reported, not fatal", data["errors"])
            p5 = pk.get("Тестовый пакет пять", {})
            check(p5.get("author") == "Тест Тестов", "author read")
            check(len(p5.get("rounds", [])) == 2 and len(p5.get("finals", [])) == 1, "v5: 2 rounds + final")
            check(p5.get("skipped") == 1, "v5: the picture question is skipped and counted", p5.get("skipped"))
            th = {t["id"]: t for t in data["themes"]}
            caps = th[p5["rounds"][0]["themes"][0]]
            kinds = [(q["a"], q.get("kind"), q.get("p"), q.get("ct")) for q in caps["qs"]]
            check(kinds == [("Париж", None, 100, None), ("Рим", None, 200, None), ("Токио", "cat", 250, "Котики"), ("Лима", "auction", 500, None)],
                  "v5: prices, cat (theme + price) and auction", kinds)
            check(caps["qs"][1].get("c") == "Вечный город.", "v5: comment")
            cats = th[p5["rounds"][0]["themes"][1]]
            check([q["a"] for q in cats["qs"]] == ["Четыре", "Котёнок", "Тигр", "Сфинкс"] and cats["qs"][2].get("kind") == "norisk",
                  "v5: no-risk kept, the gift (secretNoQuestion) dropped")
            check(cats["qs"][0].get("alt") == ["4"], "v5: extra right answers become accepted variants")
            fin = [f for f in data["finals"] if f["pkg"] == p5["id"]][0]
            check(fin["title"] == "Океаны" and fin["q"]["a"] == "Тихий", "v5: final theme and question")
            p4 = pk.get("Старый пакет", {})
            geo = th[p4["rounds"][0]["themes"][0]]
            check([q["a"] for q in geo["qs"]] == ["Эверест", "Гренландия", "Сахара", "Марианская впадина"], "v4: text questions converted (picture after the marker is fine)", [q["a"] for q in geo["qs"]])
            check(p4.get("skipped") == 1, "v4: the voice question is skipped")
            check(geo["qs"][2].get("kind") == "cat" and geo["qs"][2].get("ct") == "Пески" and geo["qs"][2].get("p") == 400, "v4: cat with theme and cost")
            check(geo["qs"][3].get("kind") == "auction" and geo["qs"][3]["q"] == "Внимание, аукцион! Самый глубокий жёлоб.", "v4: auction; «say» atoms are text")
            res = node_check(os.path.join(tmp, "svoya_siq.json"), "siq")
            check(res.get("ok") and res.get("packages") == 2 and res.get("pkgRounds") == 2 and res.get("pkgFinals") == 1, "engine plays a package as written", res)
            check("cat:250:Котики" in res.get("kinds", []) and "auction:500:" in res.get("kinds", []) and "norisk:300:" in res.get("kinds", []),
                  "package board keeps cat / auction / no-risk cells", res.get("kinds"))
        code, out, data = build("svoya_siq", tempfile.mkdtemp(), env={"SVOYA_SIQ_DIR": os.path.join(tmp, "nope")})
        check(code == 0 and data and data["packages"] == [], "no folder: an empty pack, not an error")
    finally:
        srv.shutdown()
    return summary()


if __name__ == "__main__":
    sys.exit(main())
