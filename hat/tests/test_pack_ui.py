#!/usr/bin/env python3
"""The hub pack `hat_words` end to end: a local hub builds it from a FAKE SPARQL endpoint (canned rows), the TV
loads it ('hub'), plays «Крокодил» with a film title, then the hub disappears and the TV uses its cached copy.

    python3 tests/test_pack_ui.py
"""
import sys, json, threading, tempfile, http.server, urllib.parse, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

FILMS = ["Бриллиантовая рука", "Иван Васильевич меняет профессию", "Москва слезам не верит", "Служебный роман",
         "Белое солнце пустыни", "Джентльмены удачи", "Кавказская пленница", "Любовь и голуби"]
ONES = ["ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"]


EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]


def rows(q):
    if 'LANG(?label) = "en"' in q:
        if "Q3624078" in q:
            base, n, stem = ["France", "Japan", "Brazil"], 160, "Country"
        elif "Q202866" in q:
            base, n, stem = ["The Lion King", "Toy Story", "Frozen"], 50, "Cartoon"
        else:
            base, n, stem = ["Titanic", "Star Wars", "Jurassic Park", "Home Alone", "Paddington"], 70, "Film"
        return [{"item": "Q%d" % (i + 1), "label": base[i] if i < len(base) else stem + " " + " ".join(EN_ONES[int(c)] for c in str(i)), "links": 300 - i} for i in range(n)]
    if "Q3624078" in q:
        base, n, stem = ["Россия", "Франция", "Япония"], 160, "Страна"
    elif "Q202866" in q:
        base, n, stem = ["Ну, погоди!", "Ёжик в тумане", "Чебурашка"], 50, "Мультик"
    else:
        base, n, stem = FILMS, 70, "Фильм"
    return [{"item": "Q%d" % (i + 1), "label": base[i] if i < len(base) else stem + " " + " ".join(ONES[int(c)] for c in str(i)), "links": 300 - i} for i in range(n)]


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.reply(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("query", [""])[0])

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        self.reply(urllib.parse.parse_qs(body).get("query", [body])[0])

    def reply(self, q):
        out = {"head": {"vars": ["item", "label", "links"]}, "results": {"bindings": [
            {"item": {"type": "uri", "value": "http://www.wikidata.org/entity/" + r["item"]},
             "label": {"type": "literal", "xml:lang": "ru", "value": r["label"]},
             "links": {"type": "literal", "datatype": "http://www.w3.org/2001/XMLSchema#integer", "value": str(r["links"])}} for r in rows(q)]}}
        raw = json.dumps(out).encode()
        self.send_response(200); self.send_header("Content-Type", "application/sparql-results+json")
        self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def log_message(self, *a):
        pass


def main():
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    fake = http.server.HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    state = tempfile.mkdtemp(prefix="hat-pack-")
    hub = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--port", str(PORT), "--host", "127.0.0.1", "--no-state",
                            "--packs-dir", str(ROOT / "packs"), "--data-dir", state, "--fetch-interval", "0",
                            "--sparql-url", "http://127.0.0.1:%d/sparql" % fake.server_port], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ready = False
        for _ in range(100):
            try:
                with urllib.request.urlopen(HUB + "/packs/hat_words.json", timeout=1) as r:
                    built = json.load(r); ready = True; break
            except Exception:
                time.sleep(0.2)
        check(ready, "the hub built hat_words from the (fake) SPARQL endpoint and serves it")
        check(built["version"] == 1 and [s["id"] for s in built["sets"]] == ["films", "cartoons", "countries"], "served pack has the agreed shape")

        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = ctx.new_page(); attach(tv, tolerate_hub=True)
            tv.goto(URL)
            tv.wait_for_function("() => HatApp.packSource() !== 'bundled' || HatApp.sets().length > 10", timeout=6000)
            check(tv.evaluate("() => HatApp.packSource()") == "hub", "TV loads the pack from the hub")
            ids = tv.evaluate("() => HatApp.sets().map(s => s.id)")
            check(len(ids) == 13 and ids[-3:] == ["films", "cartoons", "countries"], "pack sets are appended to the 10 bundled ones")
            ok(tv, "v-croc")
            check(tv.locator("[data-id=set-films]").count() == 1, "setup offers «Фильмы»")
            ok(tv, "set-films")
            check("Названия известных" in tv.inner_text(".set-note"), "with its note and size (%s)" % tv.inner_text(".set-note"))
            shot(tv, "60-setup-with-pack")
            explore(tv, "setup with pack sets")
            ok(tv, "next")
            tv.wait_for_function("() => HatApp.hub().usable", timeout=6000)
            ok(tv, "start"); tv.keyboard.press("Enter")
            ok(tv, "go")
            word = tv.inner_text(".wordcard-word")
            films = set(built["sets"][0]["words"])
            check(word in films, "a film title is the word on the TV, with its own capitals (%s)" % word)
            fits = tv.evaluate("() => { const c = document.querySelector('.wordcard').getBoundingClientRect(), w = document.querySelector('.wordcard-word').getBoundingClientRect(); return w.left >= c.left && w.right <= c.right && w.top >= c.top && w.bottom <= c.bottom; }")
            check(fits, "the title fits its card")
            shot(tv, "61-turn-film")
            ctx.close()

            stop_hub(hub)
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
            ctx.add_init_script("try { localStorage.setItem('party:pack:hat_words', %s); } catch (e) {}" % json.dumps(json.dumps({"at": 1, "data": built})))
            tv = ctx.new_page(); attach(tv, tolerate_hub=True)
            tv.goto(URL)
            tv.wait_for_function("() => HatApp.sets().length > 10", timeout=6000)
            check(tv.evaluate("() => HatApp.packSource()") == "cache", "without the hub the cached copy is used")
            ctx.close()
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
            ctx.add_init_script("try { localStorage.setItem('party:pack:hat_words', %s); } catch (e) {}" % json.dumps(json.dumps({"at": 1, "data": {"version": 2, "sets": built["sets"]}})))
            tv = ctx.new_page(); attach(tv, tolerate_hub=True)
            tv.goto(URL)
            tv.wait_for_timeout(1500)
            check(tv.evaluate("() => HatApp.packSource()") == "bundled" and tv.evaluate("() => HatApp.sets().length") == 10, "a cached pack of another version is ignored: bundled sets only")
            ctx.close()

            # English TV (fresh browser = English): the same cached pack, its English sets (sets_en)
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
            ctx.add_init_script("try { localStorage.setItem('party:pack:hat_words', %s); } catch (e) {}" % json.dumps(json.dumps({"at": 1, "data": built})))
            tv = ctx.new_page(); attach(tv, tolerate_hub=True)
            tv.goto(URL_EN)
            tv.wait_for_function("() => HatApp.sets().length > 10", timeout=6000)
            en_sets = tv.evaluate("() => HatApp.sets().map(s => s.id + ':' + s.title)")
            check(tv.evaluate("() => TV.lang") == "en" and en_sets[-3:] == ["films:Films", "cartoons:Cartoons", "countries:Countries"],
                  "English TV appends the English pack sets %s" % en_sets[-3:])
            check(tv.evaluate("() => HatApp.sets().filter(s => s.id === 'films')[0].words.indexOf('Titanic') >= 0"), "English films come from sets_en")
            ok(tv, "v-croc")
            ok(tv, "set-films")
            check("Famous films" in tv.inner_text(".set-note"), "English note (%s)" % tv.inner_text(".set-note"))
            shot(tv, "en-60-setup-with-pack")
            check(errors == [], "no console errors: %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
        fake.shutdown()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
