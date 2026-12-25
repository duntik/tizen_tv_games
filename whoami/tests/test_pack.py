#!/usr/bin/env python3
"""Content pack `whoami_cards`: build() + validate() on canned Wikidata rows, the hub's own --build-pack CLI against
a fake SPARQL endpoint, and the TV loading the pack from a running hub (then from its cache with the hub gone).

    python3 tests/test_pack.py
"""
import sys, json, os, tempfile, threading, subprocess, importlib.util, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

spec = importlib.util.spec_from_file_location("whoami_cards", str(ROOT / "packs" / "whoami_cards.py"))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)

NAMES = ["Александр Пушкин", "Лев Толстой", "Пётр Чайковский", "Юрий Гагарин", "Альберт Эйнштейн", "Чарли Чаплин", "Иван Шишкин",
         "Антон Чехов", "Николай Гоголь", "Михаил Ломоносов", "Мария Кюри", "Исаак Ньютон", "Чарльз Дарвин", "Жюль Верн",
         "Марк Твен", "Виктор Гюго", "Оноре де Бальзак", "Сергей Есенин", "Владимир Маяковский", "Иван Крылов", "Фредди Меркьюри",
         "Элвис Пресли", "Джон Леннон", "Владимир Высоцкий", "Юрий Никулин", "Анна Павлова", "Лев Яшин", "Пеле Тест", "Нил Армстронг",
         "Алексей Леонов", "Сергей Рахманинов", "Михаил Глинка", "Модест Мусоргский", "Николай Римский-Корсаков", "Иван Айвазовский",
         "Илья Репин", "Василий Суриков", "Казимир Малевич", "Василий Кандинский", "Марк Шагал", "Сальвадор Дали", "Пабло Пикассо"]
EN = ["Alexander Pushkin", "Leo Tolstoy", "Pyotr Ilyich Tchaikovsky", "Yuri Gagarin", "Albert Einstein", "Charlie Chaplin",
      "Ivan Shishkin", "Anton Chekhov", "Nikolai Gogol", "Mikhail Lomonosov", "Marie Curie", "Isaac Newton", "Charles Darwin",
      "Jules Verne", "Mark Twain", "Victor Hugo (writer)", "Honoré de Balzac", "Сергей Есенин", None,
      "Ivan Krylov", "Freddie Mercury", "Elvis Presley", "John Lennon", "Vladimir Vysotsky", "Yuri Nikulin", "Anna Pavlova",
      "Lev Yashin", "Pele Test", "Neil Armstrong", "Alexei Leonov", "Sergei Rachmaninoff", "Mikhail Glinka"]
OCC = list(pack.OCCUPATIONS)


def rows():
    out = []
    for i, n in enumerate(NAMES):
        r = {"p": "Q%d" % (1000 + i), "pLabel": n, "occ": OCC[i % len(OCC)], "links": 300 - i}
        if i < len(EN) and EN[i]:
            r["pEn"] = EN[i]                # some with English labels; one Cyrillic "English" label, the rest without
        out.append(r)
    out.append({"p": "Q1000", "pLabel": "Александр Пушкин", "occ": "Q49757", "links": 300})      # second occupation
    out.append({"p": "Q2000", "pLabel": "William Shakespeare", "occ": "Q36180", "links": 400})    # no Russian label
    out.append({"p": "Q2001", "pLabel": "Q2001", "occ": "Q36180", "links": 400})                  # bare id
    out.append({"p": "Q2002", "pLabel": "Очень-очень длинное имя человека из прошлого века", "occ": "Q36180", "links": 400})
    out.append({"p": "Q2003", "pLabel": "Кто-то Неизвестный", "occ": "Q99999", "links": 400})    # occupation not asked for
    out.append({"p": "Q2004", "pLabel": "Майя Плисецкая (балерина)", "occ": "Q33999", "links": 200})
    return out


class Ctx:
    name = "whoami_cards"
    previous = None

    def sparql(self, q):
        assert "wdt:P106" in q and "FILTER(YEAR(?died) < 2000)" in q
        return rows()

    def log(self, m):
        pass


def sparql_json():
    vars_ = ["p", "pLabel", "pEn", "occ", "links"]
    b = []
    for r in rows():
        b.append({"p": {"type": "uri", "value": "http://www.wikidata.org/entity/" + r["p"]},
                  "pLabel": {"type": "literal", "value": r["pLabel"], "xml:lang": "ru"},
                  **({"pEn": {"type": "literal", "value": r["pEn"], "xml:lang": "en"}} if r.get("pEn") else {}),
                  "occ": {"type": "uri", "value": "http://www.wikidata.org/entity/" + r["occ"]},
                  "links": {"type": "literal", "value": str(r["links"]), "datatype": "http://www.w3.org/2001/XMLSchema#integer"}})
    return json.dumps({"head": {"vars": vars_}, "results": {"bindings": b}}).encode()


class Fake(BaseHTTPRequestHandler):
    def _ok(self):
        body = sparql_json()
        self.send_response(200)
        self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._ok()

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self._ok()

    def log_message(self, *a):
        pass


def main():
    data = pack.build(Ctx())
    cards = data["sets"][0]["cards"]
    texts = [c["t"] for c in cards]
    check(data["version"] == 1 and data["sets"][0]["id"] == "wd_famous", "shape: version 1, one set")
    check(pack.validate(data) == [], "canned build validates")
    check("William Shakespeare" not in texts and "Q2001" not in texts, "Latin labels and bare ids are dropped")
    check(all(len(t) <= 34 for t in texts), "overlong labels dropped")
    check("Кто-то Неизвестный" not in texts, "occupations not asked for are ignored")
    check("Майя Плисецкая" in texts, "«(балерина)» suffix cut")
    check(texts.count("Александр Пушкин") == 1, "a person with two occupations appears once")
    push = [c for c in cards if c["t"] == "Александр Пушкин"][0]
    check("писатель" in push["h"] and "поэт" in push["h"], "…with both occupations in the hint (%s)" % push["h"])
    check(texts[0] == "Майя Плисецкая" or texts.index("Александр Пушкин") < texts.index("Лев Толстой"), "ranked by sitelinks")
    check(pack.validate({"version": 2, "sets": []}) != [], "validate rejects a wrong version")
    en = {c["t"]: c for c in cards if c.get("t_en")}
    check(data["sets"][0].get("title_en") == "Famous people+" and data["sets"][0].get("about_en"), "English set title and category")
    check(en.get("Лев Толстой", {}).get("t_en") == "Leo Tolstoy" and en["Лев Толстой"]["h_en"].startswith("by profession: "), "English label + English hint on the same card")
    check(en.get("Виктор Гюго", {}).get("t_en") == "Victor Hugo", "English «(writer)» suffix cut")
    check("Сергей Есенин" not in en and "Владимир Маяковский" not in en, "Cyrillic or missing English label -> no t_en (card stays Russian-only)")
    check(len(en) == 30, "30 cards playable in English (%d)" % len(en))
    bad_en = json.loads(json.dumps(data)); bad_en["sets"][0]["cards"][0]["t_en"] = "Лев"
    check(any("English" in x for x in pack.validate(bad_en)), "validate rejects a Cyrillic English label")
    bad = json.loads(json.dumps(data))
    bad["sets"][0]["cards"].append({"t": "Лев Толстой"})
    bad["sets"][0]["cards"].append({"t": "John Smith"})
    p = pack.validate(bad)
    check(any("duplicate" in x for x in p) and any("bad card" in x for x in p), "validate reports duplicates and non-Russian cards")
    small = {"version": 1, "sets": [{"id": "x", "title": "x", "cards": [{"t": "Лев Толстой"}]}]}
    check(any("only 1 cards" in x for x in pack.validate(small)), "validate rejects a set that came back too small")

    # the bundled cards have exactly the same shape
    js = (ROOT / "src" / "cards.js").read_text(encoding="utf-8")
    bundled = json.loads(js[js.index("var WHOAMI_CARDS = ") + len("var WHOAMI_CARDS = "):].rstrip().rstrip(";"))
    check(bundled["version"] == 1 and all({"id", "title", "about", "kind", "cards"} <= set(s) for s in bundled["sets"]), "bundled data uses the pack shape")
    check(pack.validate(bundled) == [], "bundled data passes the pack validator")

    # fake SPARQL endpoint + the hub's CLI
    srv = HTTPServer(("127.0.0.1", FAKE_PORT), Fake)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = os.path.join(tempfile.mkdtemp(), "p.json")
    r = subprocess.run([sys.executable, str(PARTY / "server.py"), "--packs-dir", str(ROOT / "packs"), "--build-pack", "whoami_cards",
                        "--out", out, "--sparql-url", "http://127.0.0.1:%d/sparql" % FAKE_PORT, "--fetch-interval", "0"], capture_output=True, text=True, timeout=60)
    check(r.returncode == 0, "hub --build-pack succeeds (%s)" % (r.stdout + r.stderr)[-300:])
    built = json.load(open(out, encoding="utf-8"))
    check([c["t"] for c in built["sets"][0]["cards"]] == texts, "hub build = direct build")

    # a running hub builds it; the TV loads it, then uses the cache when the hub is gone
    data_dir = tempfile.mkdtemp()
    state = tempfile.mkdtemp()
    proc = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--port", str(PORT), "--host", "127.0.0.1", "--state", os.path.join(state, "s.json"),
                             "--packs-dir", str(ROOT / "packs"), "--data-dir", data_dir, "--sparql-url", "http://127.0.0.1:%d/sparql" % FAKE_PORT,
                             "--fetch-interval", "0"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ok_ = False
        for _ in range(100):
            try:
                with urllib.request.urlopen(HUB + "/packs/whoami_cards.json", timeout=1) as resp:
                    ok_ = json.load(resp)["version"] == 1
                    break
            except Exception:
                time.sleep(0.2)
        check(ok_, "running hub built and serves the pack")
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={"width": 1920, "height": 1080})
            ctx.add_init_script("window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = ctx.new_page()
            attach(tv, tolerate_hub=True)
            tv.goto(URL)
            check(wait_for(lambda: tv.evaluate("() => WhoApp.packSource()") == "hub"), "TV loads the pack from the hub")
            check(tv.evaluate("() => WhoApp.sets().some(s => s.id === 'wd_famous' && s.cards.length >= 30)"), "pack set added to the bundled sets")
            check(tv.evaluate("() => WhoApp.sets().filter(s => s.kind !== 'pack').length") == 10, "bundled sets kept")
            wait_for(lambda: tv.evaluate("() => WhoApp.hub().usable"))
            ok(tv, "mode-classic")
            check(wait_for(lambda: screen(tv) == "lobby"), "lobby opens")
            ok(tv, "opt-sets")
            wait_for(lambda: screen(tv) == "sets")
            check(T("Знаменитости+", "Famous people+") in tv.evaluate("() => document.querySelector('.tv-stage').innerText"), "pack set offered on the sets screen")
            if LANG == "en":
                check(tv.evaluate("() => { const s = WhoApp.sets().find(s => s.id === 'wd_famous'); return s.cards.length === 30 && s.cards.every(c => /^[A-Z]/.test(c.t) && /^by profession/.test(c.h)); }"),
                      "English game: the pack set has only the 30 English-labelled cards, English hints")
            shot(tv, "60-sets-with-pack")
            check(small_text(tv) == [], "sets screen with the pack: no text under 28px")
            stop_hub(proc)
            proc = None
            tv.reload()
            check(wait_for(lambda: tv.evaluate("() => WhoApp.packSource()") == "cache", 8), "hub gone: the TV uses its cached copy")
            check(errors == [], "no console errors %s" % errors[:3])
            b.close()
    finally:
        if proc:
            stop_hub(proc)
        srv.shutdown()
    print("\n%d checks passed" % len(passed))


def wait_for(fn, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    return False


if __name__ == "__main__":
    main()
