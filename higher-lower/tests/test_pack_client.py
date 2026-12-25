#!/usr/bin/env python3
"""The game with a live hub that serves the hl_facts pack.   python3 tests/test_pack_client.py

Hub on 127.0.0.1:8954 builds packs/hl_facts.py from the fake SPARQL endpoint of test_pack.py,
then the TV page must: take the pack from the hub, merge it over the bundled set, show item
photos (and fall back to the typographic plate when a photo fails), keep the daily game on the
bundled data, and use the cached copy when the hub is gone."""
import base64, os, signal, subprocess, sys, tempfile, threading, time, urllib.request, json
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from common import *
import test_pack

PORT = 8954
HUB = "http://127.0.0.1:%d" % PORT
PARTY = ROOT.parent / "party"
errors = []
# 2x2 orange PNG, stretched by the card: stands in for a Commons photo
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8Dwn4GBiQEKGBn+AwAUBQIBc3J8pAAAAABJRU5ErkJggg==")


def main():
    tmp = tempfile.mkdtemp(prefix="hl-packhub-")
    fake = ThreadingHTTPServer(("127.0.0.1", 0), test_pack.Fake)           # any free port: a fake SPARQL endpoint
    test_pack.FAKE_PORT = fake.server_address[1]
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    hub = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--host", "127.0.0.1", "--port", str(PORT), "--no-state",
                            "--packs-dir", str(ROOT / "packs"), "--data-dir", os.path.join(tmp, "data"),
                            "--sparql-url", "http://127.0.0.1:%d/sparql" % test_pack.FAKE_PORT,
                            "--commons-api-url", "http://127.0.0.1:%d/w/api.php" % test_pack.FAKE_PORT, "--fetch-interval", "0",
                            "--fetch-retries", "1", "--fetch-backoff", "0.05"],
                           stdout=open(os.path.join(tmp, "hub.log"), "w"), stderr=subprocess.STDOUT)
    try:
        pack = None
        for _ in range(150):
            try:
                pack = json.loads(urllib.request.urlopen(HUB + "/packs/hl_facts.json", timeout=1).read().decode())
                break
            except Exception:
                time.sleep(0.2)
        check(pack and len(pack["categories"]) == 8, "the hub built hl_facts in the background and serves it")
        with sync_playwright() as pw:
            profile = tempfile.mkdtemp(prefix="hl-tv-")
            img_requests = []

            def wire_images(ctx):
                def handle(route):
                    img_requests.append(route.request.url)
                    if len(img_requests) % 2:
                        route.fulfill(status=200, content_type="image/png", body=PNG)
                    else:
                        route.abort()
                ctx.route("https://commons.wikimedia.org/**", handle)

            ctx = pw.chromium.launch_persistent_context(profile, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            wire_images(ctx)
            tv = ctx.pages[0]
            tv.add_init_script("try { localStorage.setItem('PARTY_URL', %s); } catch (e) {}" % json.dumps(HUB))
            # 0.2: keep the seasonal themes off so the 0.1 screens this test walks are the same on any date
            tv.add_init_script("try { if (localStorage.getItem(%s) === null) localStorage.setItem(%s, '\"off\"'); } catch (e) {}" % (json.dumps(NY_KEY), json.dumps(NY_KEY)))
            tv.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
            tv.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
            tv.goto(URL)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            # what the TV shows: in English only the items with an English name (and categories with English texts)
            hub_items = sum(len([i for i in c["items"] if (not EN or "name_en" in i)]) for c in pack["categories"] if not EN or c.get("title_en"))
            check(wait_text(tv, "[data-id=play] .tv-tile-sub", T("8 тем · %d") % hub_items if not EN or hub_items < 1000 else "8 topics · {:,}".format(hub_items)), "home counts the hub's facts (%d), not the bundled 648" % hub_items, t(tv, "[data-id=play] .tv-tile-sub"))
            key(tv, "down"); key(tv, "down"); key(tv, "down"); key(tv, "right"); key(tv, "Enter", 400)
            check(T("свежие, с сервера") in t(tv, ".hl-set-side") and T("на связи") in t(tv, ".hl-set-side"), "settings: facts come from the hub")
            built = pack["built"].split("-")
            check(("%s/%s/%s" if EN else "%s.%s.%s") % (built[2], built[1], built[0]) in t(tv, ".hl-set-side"), "settings show the pack's build date")
            shot(tv, "50-settings-hub-pack")
            key(tv, "Escape", 300); key(tv, "up"); key(tv, "up"); key(tv, "up")

            print("== a hub category with photos")
            key(tv, "Enter", 400)
            names = tv.evaluate("() => TV.focusables().map(e => e.querySelector('.tv-tile-title').textContent)")
            i = names.index(T("Высота гор"))
            for _ in range(i // 3): key(tv, "down")
            for _ in range(i % 3): key(tv, "right")
            key(tv, "Enter", 600)
            hub_names = {it["name_en" if EN else "name"]: it for c in pack["categories"] if c["id"] == "mountains" for it in c["items"] if not EN or "name_en" in it}
            seen_img = seen_plain = 0
            credit_seen = {"with": 0, "without": 0}
            credit_bad = []
            pairs = 0
            for n in range(40):      # 12 pairs, more if no credited photo has been on screen yet (about 1 card in 8 shows a photo)
                if n >= 12 and credit_seen["with"] and seen_img and seen_plain:
                    break
                pairs += 1
                wait_ready(tv)
                r = tv.evaluate(JS_ROUND)
                a, b = r["names"][0], r["names"][-1]
                assert a in hub_names and b in hub_names, "pair is not from the hub pack: %s / %s" % (a, b)
                tv.wait_for_timeout(350)
                state = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.hl-art')).map(a => [a.classList.contains('has-img'), !!a.querySelector('img'), a.querySelector('.hl-art-letter').textContent])")
                seen_img += sum(1 for s in state if s[0]); seen_plain += sum(1 for s in state if not s[0])
                bad = tv.evaluate(JS_CLIP)
                assert not bad, bad
                # photo credit: on a loaded photo only, «Photo: <author · licence> / Wikimedia Commons», small and dim
                for nm, cr in zip((a, b), tv.evaluate(JS_CREDIT)):
                    it = hub_names[nm]
                    if not cr["img"]:
                        if cr["shown"]:
                            credit_bad.append("credit on a plate without a photo: %s" % nm)
                        continue
                    want = (T("Фото: ", "Photo: ") + it["credit"] + " / Wikimedia Commons") if it.get("credit") else "Wikimedia Commons"
                    if not cr["shown"] or cr["text"] != want or not (16 <= cr["fs"] <= 18) or cr["cut"] or cr["w"] > cr["artW"] - 59:
                        credit_bad.append((nm, cr, want))
                    credit_seen["with" if it.get("credit") else "without"] += 1
                if credit_seen["with"] and not os.path.exists(str(SHOTS / "53-game-hub-photo-credit.png")) and any(c["img"] for c in tv.evaluate(JS_CREDIT)):
                    shot(tv, "53-game-hub-photo-credit")
                if seen_img and seen_plain and not os.path.exists(str(SHOTS / "51-game-hub-photo-and-fallback.png")) and state[0][0] != state[1][0]:
                    shot(tv, "51-game-hub-photo-and-fallback")
                answer(tv, "hi" if hub_names[b]["v"] > hub_names[a]["v"] else "lo")
                tv.wait_for_function("() => document.querySelector('.hl-verdict') && document.querySelector('.hl-verdict').textContent.indexOf(%s) >= 0" % json.dumps(T('Верно')), timeout=4000)
            check(True, "%d pairs from the hub pack answered correctly using the pack's values" % pairs)
            check(seen_img > 0 and seen_plain > 0, "cards with a loaded photo (%d) and with the typographic fallback (%d) both occur" % (seen_img, seen_plain))
            check(pack and any("credit" in it for c in pack["categories"] for it in c["items"]), "the hub's pack carries photo credits from the (fake) Commons API")
            check(not credit_bad and credit_seen["with"] > 0, "every shown photo has its credit (%s), «%s<author · licence> / Wikimedia Commons» at 16–18 px; none on the fallback plates"
                  % (credit_seen, T("Фото: ", "Photo: ")), credit_bad[:3])
            check(len(img_requests) > 0 and all(u.startswith("https://commons.wikimedia.org/wiki/Special:FilePath/") for u in img_requests), "photos are requested from Wikimedia Commons only")
            check(tv.evaluate("() => document.querySelectorAll('.hl-art img:not(.is-ready)').length") == 0, "a failed photo leaves no broken <img> behind")
            key(tv, "Escape", 300); key(tv, "right"); key(tv, "Enter", 500)
            if screen(tv) == "result":
                key(tv, "Escape", 300)
            key(tv, "Escape", 300)
            check(screen(tv) == "home", "back home")

            print("== daily game ignores the hub pack")
            key(tv, "down"); key(tv, "Enter", 600); wait_ready(tv)
            r = read_round(tv)       # raises KeyError if the names are not in the bundled data
            check(r["a"] not in hub_names and r["b"] not in hub_names, "the daily pair comes from the bundled set (same for every TV)")
            key(tv, "Escape", 300); key(tv, "right"); key(tv, "Enter", 400)
            # closing the page first makes Chromium write localStorage (the cached pack) to disk at once; a bare
            # ctx.close() sometimes lost it (about 1 run in 3: the restart below then showed the bundled set)
            tv.close(); time.sleep(1)
            ctx.close()

            print("== hub off: cached copy")
            hub.send_signal(signal.SIGTERM); hub.wait(timeout=5)
            ctx = pw.chromium.launch_persistent_context(profile, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            wire_images(ctx)
            tv = ctx.pages[0]
            tv.goto(URL)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            check(wait_text(tv, "[data-id=play] .tv-tile-sub", T("8 тем · %d") % hub_items if not EN or hub_items < 1000 else "8 topics · {:,}".format(hub_items)), "after a restart with the hub off the cached pack is used", [hub_items, t(tv, "[data-id=play] .tv-tile-sub")])
            key(tv, "down"); key(tv, "down"); key(tv, "down"); key(tv, "right"); key(tv, "Enter", 400)
            check(wait_text(tv, ".hl-set-side", T("из памяти телевизора")), "settings: facts come from the TV's cache")
            check(T("не отвечает") in t(tv, ".hl-set-side"), "…and the hub is reported as not answering")
            shot(tv, "52-settings-cached-pack")

            print("== a pack of another version is ignored")
            tv.evaluate("() => { const k = 'party:pack:hl_facts'; const box = JSON.parse(localStorage.getItem(k)); box.data.version = 2; localStorage.setItem(k, JSON.stringify(box)); }")
            ctx.close()
            ctx = pw.chromium.launch_persistent_context(profile, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tv = ctx.pages[0]
            tv.goto(URL)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            tv.wait_for_timeout(1500)
            check(T("8 тем · 648") in t(tv, "[data-id=play] .tv-tile-sub"), "version 2 in the cache -> the bundled 648 facts are used", t(tv, "[data-id=play] .tv-tile-sub"))
            merged = tv.evaluate("""() => { const p = JSON.parse(JSON.stringify(HL_BUNDLED)); p.source = 'x';
                p.categories = [ { id: 'broken' }, Object.assign({}, p.categories[0], { id: 'planets', title: 'Планеты', items: p.categories[0].items.slice(0, 20).concat([{id: 1, name: 'x'}, {id: 'a', name: 'Latin', v: 5}]) }),
                                 Object.assign({}, p.categories[2], { items: p.categories[2].items.slice(0, 5) }) ];
                const m = HL.merge(HL.localizeSet(HL_BUNDLED), p); return { n: m.categories.length, last: m.categories[m.categories.length - 1].items.length, rej: m.rejected, mountains: m.categories[2].items.length }; }""")
            check(merged["n"] == 9 and merged["last"] == 20 and merged["mountains"] == len([c for c in DATA["categories"] if c["id"] == "mountains"][0]["items"]) and len(merged["rej"]) == 2,
                  "merge: a new hub category is added (junk items dropped), broken or tiny ones are rejected and the bundled category stays", merged)
            check(not errors, "no console errors", errors[:3])
            ctx.close()
    finally:
        fake.shutdown()
        if hub.poll() is None:
            hub.send_signal(signal.SIGTERM)
            try:
                hub.wait(timeout=5)
            except Exception:
                hub.kill()
    print("\nALL %d CHECKS PASSED" % len(passed))


def wait_text(page, sel, text, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        if text in t(page, sel):
            return True
        time.sleep(0.15)
    return False


if __name__ == "__main__":
    main()
