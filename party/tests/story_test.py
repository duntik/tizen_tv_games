#!/usr/bin/env python3
"""Stories (hub 1.5.0 / party 1.9.0) and the phone page pieces of 1.9.0 (the text view's `keys` and `autocap`, the
`pocket` of secret words, `book`, `link`).

Run:  python3 tests/story_test.py      (own hub on port 8797; PARTY_TEST_PORT=… to change;
      PARTY_SERVER_CMD="dotnet …/HubTest.dll {port} party {state}" runs it against the C# hub,
      PARTY_SERVER_CMD="node lg/service/main.js --port {port} --res party --state {state}" against the LG hub;
      the local cloud hub: start it with cloud/tests/devhub.py, then PARTY_TEST_PORT=<its port> PARTY_SERVER_CMD="sleep 600"
      STORY_NO_RESTART=1)

[1] the wire: POST /api/rooms/CODE/story {token, story} -> {id, path}; GET /api/stories/ID gives it back; a wrong
    token (403), no story or not an object (400), too big (413), an unknown room (404), an unknown or malformed id
    (404 no_story); {id} of the room's own story replaces it, of another room's makes a new one; GET /story/ID and
    /story serve the page; older endpoints unchanged.
[2] a restart of the hub keeps the stories (the file next to the state file).
[3] party.js room.story(): the id and the phone URL; a closed room -> {code: 'closed'}.
[4] the story page: title, genre, the words underlined in their authors' colours, paragraphs, authors, the best
    word, «Copy the text», English and Russian, a story that does not exist, nothing but the hub is loaded.
[5] the phone page: `keys` type into the text field at the caret (the field keeps the focus) and the answer is sent
    with them; `autocap: false`; `pocket` on text / choice / message views (done words struck through); `book`;
    `link` opens the story; an older view without these fields is unchanged.
"""
import json, os, re, subprocess, sys, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8797)
HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-story-")
STATE = os.path.join(TMP, "state.json")
results, console_errors = [], []
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
os.makedirs(SHOTS, exist_ok=True)


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def start_server():
    alt = os.environ.get("PARTY_SERVER_CMD")
    if alt:
        cmd = alt.replace("{port}", str(PORT)).replace("{state}", STATE).split()
    else:
        cmd = [sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
               "--state", STATE, "--no-packs"]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=os.path.dirname(ROOT))
    for _ in range(150):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            break
        except Exception:
            time.sleep(0.1)
    return p


def stop_server(p):
    if p and p.poll() is None:
        p.terminate()
        try:
            p.wait(5)
        except Exception:
            p.kill()


def wait(fn, timeout=6.0, step=0.05):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    try:
        return fn()
    except Exception:
        return None


def api(method, path, body=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(HUB + path, data=data, method=method, headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            b = r.read()
            return (r.status, b.decode("utf-8"), r.headers.get("Content-Type", "")) if raw else (r.status, json.loads(b or b"{}"))
    except urllib.error.HTTPError as e:
        b = e.read()
        if raw:
            return e.code, b.decode("utf-8", "replace"), e.headers.get("Content-Type", "")
        try:
            return e.code, json.loads(b or b"{}")
        except Exception:
            return e.code, {}


STORY = {
    "v": 1, "app": "oneword", "lang": "en", "title": "The Penguin Who Flew", "genre": "Fairy tale", "at": 1798761600000,
    "authors": [{"name": "Anna", "color": "#e5484d"}, {"name": "Ben", "color": "#3b82f6"}],
    "paras": [[["Once upon a time there lived", -1], [" a", 0], [" penguin", 1], [",", 1], [" who", 0], [" dreamed", 1], [".", 1]],
              [["One", 0], [" day", 1], [" he", 0], [" flew", 1], ["!", 1]]],
    "best": {"word": "penguin", "name": "Ben"},
}


def wire():
    print("\n[1] the wire")
    st, r = api("POST", "/api/rooms", {"game": "storytest", "title": "Story", "lang": "en"})
    code, token = r["code"], r["token"]
    st, r2 = api("POST", "/api/rooms", {"game": "storytest", "title": "Other"})
    code2, token2 = r2["code"], r2["token"]
    st, r = api("POST", "/api/rooms/%s/story" % code, {"token": token, "story": STORY})
    check(st == 200 and r.get("ok") and re.match(r"^[a-z0-9]{4,16}$", r.get("id", "")) and r.get("path") == "/story/" + r.get("id", ""),
          "POST story -> 200 {id, path}", (st, r))
    sid = r.get("id")
    st, g = api("GET", "/api/stories/" + sid)
    check(st == 200 and g.get("story") == STORY and g.get("id") == sid and isinstance(g.get("at"), int), "GET /api/stories/ID gives the story back", (st, g))
    check("token" not in json.dumps(g) and "room" not in g, "the answer carries neither the room nor its token", g)
    check(api("POST", "/api/rooms/%s/story" % code, {"token": "nope", "story": STORY})[0] == 403, "a wrong token -> 403")
    check(api("POST", "/api/rooms/%s/story" % code, {"token": token})[0] == 400, "no story -> 400")
    st, r = api("POST", "/api/rooms/%s/story" % code, {"token": token, "story": [1, 2]})
    check(st == 400 and r.get("error") == "bad_story", "a story that is not an object -> 400 bad_story", (st, r))
    st, r = api("POST", "/api/rooms/%s/story" % code, {"token": token, "story": {"title": "x" * 30000}})
    check(st == 413, "a story over 24 KB -> 413", (st, r))
    check(api("POST", "/api/rooms/XXXX/story", {"token": token, "story": STORY})[0] == 404, "an unknown room -> 404")
    st, r = api("GET", "/api/stories/zzzzzz")
    check(st == 404 and r.get("error") == "no_story", "an unknown id -> 404 no_story", (st, r))
    check(api("GET", "/api/stories/..%2f..%2fetc")[0] == 404, "a malformed id -> 404")
    st, r = api("POST", "/api/rooms/%s/story" % code, {"token": token, "story": dict(STORY, title="Renamed"), "id": sid})
    check(st == 200 and r.get("id") == sid and api("GET", "/api/stories/" + sid)[1]["story"]["title"] == "Renamed",
          "{id} of the room's own story replaces it", (st, r))
    st, r = api("POST", "/api/rooms/%s/story" % code2, {"token": token2, "story": {"title": "Theirs"}, "id": sid})
    check(st == 200 and r.get("id") != sid and api("GET", "/api/stories/" + sid)[1]["story"]["title"] == "Renamed",
          "{id} of another room's story makes a new one and leaves it alone", (st, r))
    st, body, ctype = api("GET", "/story/" + sid, raw=True)
    check(st == 200 and "text/html" in ctype and "/api/stories/" in body, "GET /story/ID serves the page", (st, ctype))
    check(api("GET", "/story", raw=True)[0] == 200, "GET /story serves the page too")
    st, body, ctype = api("GET", "/", raw=True)
    check(st == 200 and "text/html" in ctype, "the phone page is still there")
    st, h = api("GET", "/health")
    check(st == 200 and h.get("ok"), "/health", h)
    check(api("GET", "/api/rooms/" + code)[0] == 200, "room info unchanged")
    return code, token, sid


def restart_keeps(sid, srv):
    print("\n[2] a restart keeps the stories")
    if os.environ.get("STORY_NO_RESTART") or os.environ.get("PARTY_SERVER_CMD", "").startswith("sleep"):
        print("  (skipped)")
        return srv
    time.sleep(0.6)
    stop_server(srv)
    srv = start_server()
    st, g = api("GET", "/api/stories/" + sid)
    check(st == 200 and g.get("story", {}).get("title") == "Renamed", "the story is there after the hub restarted", (st, g))
    return srv


def page(browser, sid):
    print("\n[4] the story page")
    for lang in ("en", "ru"):
        ctx = browser.new_context(**IPHONE, locale="ru-RU" if lang == "ru" else "en-GB")
        p = ctx.new_page()
        reqs = []
        p.on("request", lambda r: reqs.append(r.url))
        p.on("pageerror", lambda e: console_errors.append(("story", str(e))))
        if lang == "ru":
            ru = dict(STORY, lang="ru", title="Пингвин, который летал", genre="Сказка",
                      paras=[[["Жил-был", -1], [" пингвин", 0], [",", 0], [" который", 1], [" мечтал", 0], [".", 0]]],
                      authors=[{"name": "Аня", "color": "#ff6b8b"}, {"name": "Боря", "color": "not-a-colour"}],
                      best={"word": "пингвин", "name": "Аня"})
            st, r = api("POST", "/api/rooms", {"game": "storytest", "title": "История", "lang": "ru"})
            st, r = api("POST", "/api/rooms/%s/story" % r["code"], {"token": r["token"], "story": ru})
            url = "%s/story/%s" % (HUB, r["id"])
        else:
            url = "%s/story/%s" % (HUB, sid)
        p.goto(url)
        p.wait_for_selector(".book h1", timeout=8000)
        title = p.text_content("h1")
        check(title == ("Renamed" if lang == "en" else "Пингвин, который летал"), "%s: the title" % lang, title)
        check(p.title() == title, "%s: the page title" % lang, p.title())
        cols = p.evaluate("() => Array.from(document.querySelectorAll('.text span.w')).map(s => [s.textContent, getComputedStyle(s).borderBottomColor])")
        if lang == "en":
            check(["penguin", "rgb(59, 130, 246)"] in cols and ["a", "rgb(229, 72, 77)"] in cols, "en: each word underlined in its author's colour", cols)
            check(p.locator(".text p").count() == 2 and p.locator(".text span.s").first.text_content() == "Once upon a time there lived",
                  "en: two paragraphs, the opening line in its own style")
            body = p.text_content("body")
            check("Authors:" in body and "Anna" in body and "Best word: «penguin» — Ben" in body and "Copy the text" in body, "en: the authors, the best word, the buttons", body[:400])
            p.screenshot(path=os.path.join(SHOTS, "s1-story-en.png"), full_page=True)
        else:
            body = p.text_content("body")
            check("Авторы:" in body and "Лучшее слово: «пингвин» — Аня" in body and "Скопировать текст" in body, "ru: the page in Russian (by the story's language)", body[:400])
            check(["который", "rgba(0, 0, 0, 0)"] in cols, "ru: a colour that is not #rrggbb is not used", cols)
            check(p.evaluate("document.documentElement.lang") == "ru", "ru: <html lang=ru>")
            p.screenshot(path=os.path.join(SHOTS, "s2-story-ru.png"), full_page=True)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=HUB)
        p.click("button")
        check(wait(lambda: "on" in (p.get_attribute("#toast", "class") or "")), "%s: «copy» shows a toast" % lang)
        clip = p.evaluate("navigator.clipboard.readText()")
        check(title in clip and ("flew" in clip if lang == "en" else "мечтал" in clip), "%s: the copied text is the story" % lang, clip)
        check(all(u.startswith(HUB) for u in reqs), "%s: nothing but the hub is loaded" % lang, [u for u in reqs if not u.startswith(HUB)])
        ctx.close()
    p = browser.new_context(**IPHONE, locale="en-GB").new_page()
    p.goto(HUB + "/story/qqqqqq")
    check(wait(lambda: "no such story" in p.text_content("#err")), "a story that does not exist says so", p.text_content("body"))


def client(browser, code, token):
    print("\n[3] party.js room.story()")
    tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
    tv.on("pageerror", lambda e: console_errors.append(("tv", str(e))))
    tv.goto("file://" + os.path.join(HERE, "story-harness.html") + "?hub=" + HUB + "&lang=en")
    tcode = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
    check(tcode and tv.evaluate("Party.version") == "1.9.0", "Party.version 1.9.0, a room", tcode)
    tv.evaluate("""() => { H.st = null; H.room.story({title: 'From the TV', paras: [[['Hello', 0]]]}, function (e, r) { H.st = [e, r]; }); }""")
    res = wait(lambda: tv.evaluate("H.st"))
    check(res and res[0] is None and res[1]["url"] == HUB + "/story/" + res[1]["id"], "room.story() -> {id, url}", res)
    sid = res[1]["id"] if res and res[1] else ""
    tv.evaluate("""(id) => { H.st2 = null; H.room.story({title: 'Again'}, {id: id}, function (e, r) { H.st2 = [e, r]; }); }""", sid)
    res2 = wait(lambda: tv.evaluate("H.st2"))
    check(res2 and res2[1] and res2[1]["id"] == sid and api("GET", "/api/stories/" + sid)[1]["story"]["title"] == "Again", "room.story() with {id} replaces it", res2)
    tv.evaluate("() => { H.room.close(); H.st3 = null; H.room.story({a: 1}, function (e) { H.st3 = e; }); }")
    res3 = wait(lambda: tv.evaluate("H.st3"))
    check(res3 and res3.get("code") == "closed", "a closed room -> {code: 'closed'}", res3)
    return tv


def phone(browser):
    print("\n[5] the phone page: keys, pocket, book, link")
    tv = browser.new_context(viewport={"width": 1280, "height": 720}).new_page()
    tv.goto("file://" + os.path.join(HERE, "story-harness.html") + "?hub=" + HUB + "&lang=en")
    code = wait(lambda: tv.evaluate("H.ready.length && H.ready[0].code"))
    ctx = browser.new_context(**IPHONE)
    p = ctx.new_page()
    p.on("pageerror", lambda e: console_errors.append(("phone", str(e))))
    p.goto("%s/?r=%s&l=en" % (HUB, code))
    p.fill("#name", "Ann")
    p.tap("#go")
    check(wait(lambda: tv.evaluate("H.joins.length") == 1), "a phone joined")
    pid = tv.evaluate("byName('Ann')")
    view = {"type": "text", "id": "t1", "title": "Your turn · one word", "text": "…and then the penguin", "book": True, "max": 40,
            "placeholder": "One word", "button": "Done", "autocap": False,
            "keys": [".", ",", "!", "?", "—", {"text": "New paragraph", "insert": " ¶"}],
            "pocket": {"title": "Your secret words", "words": [{"text": "trampoline", "done": True}, {"text": "moon"}]}}
    tv.evaluate("(a) => H.room.send(a[0], a[1])", [pid, view])
    check(wait(lambda: p.locator("#view .keys .key").count() == 6), "six keys under the field", p.locator("#view").inner_html()[:300])
    check(p.get_attribute("#view input.input", "autocapitalize") == "off", "autocap: false -> autocapitalize=off")
    check(p.locator("#view .prompt .q.book").count() == 1, "book: the story so far in the book style")
    check(p.locator("#view .pocket .pw").count() == 2 and p.locator("#view .pocket .pw.done").text_content() == "trampoline", "the pocket: two words, one done")
    p.tap("#view input.input")
    p.keyboard.type("flew")
    p.locator("#view .keys .key", has_text="!").tap()
    check(p.input_value("#view input.input") == "flew!" and p.evaluate("document.activeElement && document.activeElement.classList.contains('input')"),
          "a key types at the caret and the field keeps the focus", p.input_value("#view input.input"))
    p.evaluate("() => { const i = document.querySelector('#view input.input'); i.setSelectionRange(0, 0); }")
    p.locator("#view .keys .key", has_text="—").tap()
    check(p.input_value("#view input.input") == "—flew!", "the caret position is kept", p.input_value("#view input.input"))
    p.locator("#view .keys .key.wide").tap()
    check(p.input_value("#view input.input") == "— ¶flew!" or p.input_value("#view input.input").count("¶") == 1, "the wide key inserts its own text", p.input_value("#view input.input"))
    p.screenshot(path=os.path.join(SHOTS, "s3-text-keys.png"))
    p.fill("#view input.input", "flew, ")
    p.locator("#view .keys .key", has_text="?").tap()
    p.locator("#view form .btn.primary").tap()
    ev = wait(lambda: [e for e in tv.evaluate("H.events") if e["type"] == "submit"])
    check(ev and ev[0]["value"] == "flew, ?", "the answer goes with what the keys typed", ev)
    tv.evaluate("(a) => H.room.send(a[0], a[1])", [pid, {"type": "choice", "id": "c1", "title": "Whose word?", "text": "«moon»", "options": ["Ann", "Ben"],
                                                        "pocket": {"title": "Your secret words", "words": ["moon"]}}])
    check(wait(lambda: p.locator("#view .opts .btn").count() == 2 and p.locator("#view .pocket .pw").count() == 1), "a pocket on a choice view")
    tv.evaluate("(a) => H.room.send(a[0], a[1])", [pid, {"type": "message", "title": "The story is kept", "text": "Open it on your phone",
                                                        "link": {"url": HUB + "/story/zzzz", "text": "Open the story"}}])
    check(wait(lambda: p.locator("#view a.linkbtn").count() == 1), "a link on a message view")
    check(p.get_attribute("#view a.linkbtn", "href") == HUB + "/story/zzzz" and p.get_attribute("#view a.linkbtn", "target") == "_blank", "the link opens the page in a new tab")
    tv.evaluate("(a) => H.room.send(a[0], a[1])", [pid, {"type": "message", "id": "m2", "title": "Bad link", "link": {"url": "javascript:alert(1)", "text": "x"}}])
    check(wait(lambda: p.text_content("#view .msg .title") == "Bad link") and p.locator("#view a.linkbtn").count() == 0, "a javascript: link is not shown")
    tv.evaluate("(a) => H.room.send(a[0], a[1])", [pid, {"type": "text", "id": "t2", "title": "Plain", "text": "What?", "max": 20}])
    check(wait(lambda: p.locator("#view input.input").count() == 1) and p.locator("#view .keys").count() == 0 and p.locator("#view .pocket").count() == 0
          and p.get_attribute("#view input.input", "autocapitalize") == "sentences", "a text view without the new fields is as before")
    ctx.close()


def main():
    srv = start_server()
    try:
        code, token, sid = wire()
        srv = restart_keeps(sid, srv)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            client(browser, code, token)
            page(browser, sid)
            phone(browser)
            browser.close()
    finally:
        stop_server(srv)
    for c in console_errors:
        print("  console error:", c)
    check(not console_errors, "no page errors")
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
