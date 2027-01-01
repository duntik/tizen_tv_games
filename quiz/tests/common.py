"""Shared helpers for the «Квиз» tests (Playwright, keyboard only on the TV page)."""
import json, os, subprocess, sys, tempfile, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAMILY = os.path.dirname(ROOT)
SRC = os.environ.get("QUIZ_SRC") or os.path.join(ROOT, "src", "index.html")   # QUIZ_SRC: another copy of the page (old-version checks)
SHOTS = os.path.join(ROOT, "shots")
PORT = int(os.environ.get("QUIZ_PORT", "8944"))    # QUIZ_PORT: run two hub tests side by side
HUB = "http://127.0.0.1:%d" % PORT
# Language of the run: GAME_LANG=en (default — what a fresh TV shows) or ru (the page gets '?lang=ru').
LANG = os.environ.get("GAME_LANG", "en")
EN = LANG == "en"


def L(ru, en):
    """The expected text for the language of this run."""
    return en if EN else ru


def anyof(text, *opts):
    """Text of the hub's own phone page: accepted in either language."""
    return any(o.lower() in (text or "").lower() for o in opts)


LANGQ = "" if EN else "&lang=ru"     # appended to the TV page address (which always has ?hub=…)
RESTORE_JS = """(function () { try { var s = sessionStorage.getItem('__restore'); if (!s) return;
  sessionStorage.removeItem('__restore'); var o = JSON.parse(s);
  for (var k in o) { if (localStorage.getItem(k) !== o[k]) localStorage.setItem(k, o[k]); } } catch (e) {} })();"""


def reload_keep(page, url=None):
    """Reload (or open url) like an app restart, keeping localStorage. Headless Chromium on file:// sometimes shows
    the new document an older committed copy of localStorage right after large writes (cached packs), which a real
    restart of the TV app would not do — so the test hands the current storage to the next document itself, through
    a one-shot init script (window.name marks it as applied)."""
    import json as _json, random as _random
    snap = page.evaluate("() => JSON.stringify(Object.assign({}, localStorage))")
    token = "keep%d" % _random.randrange(10 ** 9)
    page.add_init_script("""(function () { try { if ((window.name || '').indexOf(%s) >= 0) return;
      var o = JSON.parse(%s); for (var k in o) { if (localStorage.getItem(k) !== o[k]) localStorage.setItem(k, o[k]); }
      window.name = (window.name || '') + ' ' + %s; } catch (e) {} })();""" % (_json.dumps(token), _json.dumps(snap), _json.dumps(token)))
    if url:
        page.goto(url)
    else:
        page.reload()


def shot_name(name):
    return name + ("-en" if EN else "")
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
results, errors = [], []


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def summary():
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("   FAILED: " + l)
    return 1 if bad else 0


def wait(fn, timeout=8.0, step=0.05):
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


# QUIZ_HUB=cs: the C# hub of the .tpk shell (needs `dotnet build -c Release shell/test` once); QUIZ_HUB=lg: the LG
# service hub (lg/service, Node). Neither serves this folder's hub packs, so the tests that need a pack skip it there.
HUBKIND = os.environ.get("QUIZ_HUB", "py")
HUBTEST = os.path.join(FAMILY, "shell", "test", "bin", "Release", "net8.0", "HubTest.dll")


def start_hub(tmp, *extra):
    if HUBKIND == "cs":
        cmd = ["dotnet", HUBTEST, str(PORT), os.path.join(FAMILY, "party"), os.path.join(tmp, "state.json")]
    elif HUBKIND == "lg":
        cmd = ["node", os.path.join(FAMILY, "lg", "service", "main.js"), "--port", str(PORT), "--res", os.path.join(FAMILY, "party"),
               "--state", os.path.join(tmp, "state.json"), "--data", os.path.join(tmp, "data")]
    else:
        cmd = [sys.executable, os.path.join(FAMILY, "party", "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
               "--state", os.path.join(tmp, "state.json"), "--packs-dir", os.path.join(ROOT, "packs"),
               "--data-dir", os.path.join(tmp, "data"), "--no-build"] + list(extra)
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    p.kill()
    raise RuntimeError("hub did not start")


def stop_hub(p):
    if p and p.poll() is None:
        p.terminate()
        try:
            p.wait(3)
        except Exception:
            p.kill()


def watch(page, name):
    """Collect JS errors and failed HTTP responses. A refused connection is the normal "no hub" case and
    Chromium reports it (and every 4xx) as a console error too, so resource errors are taken from the
    network events instead, where the URL is known."""
    def on_console(m):
        if m.type == "error" and "Failed to load resource" not in m.text:
            errors.append((name, m.text))
    def on_response(r):
        if r.status == 404 and name.startswith("phone") and "/api/rooms/" in r.url:
            return                          # a phone asking about a room that was just closed: expected
        if r.status >= 400 and not r.url.endswith("/favicon.ico"):
            errors.append((name, "HTTP %d %s" % (r.status, r.url)))
    page.on("console", on_console)
    page.on("response", on_response)
    page.on("pageerror", lambda e: errors.append((name, "PAGEERROR " + str(e) + " @ " + (getattr(e, "stack", "") or "")[:300])))
    if not name.startswith("phone"):
        page.add_init_script(RESTORE_JS)


def make_pack(tmp):
    """Build the quiz pack from canned SPARQL rows into <tmp>/data so that the hub can serve it."""
    import fake_wikidata as fw
    srv, url = fw.start()
    os.makedirs(os.path.join(tmp, "data"), exist_ok=True)
    r = subprocess.run([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--packs-dir", os.path.join(ROOT, "packs"),
                        "--data-dir", os.path.join(tmp, "data"), "--build-pack", "quiz_questions",
                        "--out", os.path.join(tmp, "data", "quiz_questions.json"), "--sparql-url", url, "--fetch-interval", "0"],
                       capture_output=True, text=True, env=dict(os.environ, QUIZ_PACK_MIN_ITEMS="20"))
    srv.shutdown()
    assert r.returncode == 0, r.stdout + r.stderr
    make_image_pack(tmp)


def make_image_pack(tmp):
    """The picture pack from canned SPARQL rows + a fake Commons API, so that the hub serves it too."""
    import fake_commons as fc
    srv, sparql, api = fc.start()
    r = subprocess.run([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--packs-dir", os.path.join(ROOT, "packs"),
                        "--data-dir", os.path.join(tmp, "data"), "--build-pack", "quiz_images",
                        "--out", os.path.join(tmp, "data", "quiz_images.json"), "--sparql-url", sparql, "--commons-api-url", api,
                        "--fetch-interval", "0"], capture_output=True, text=True, env=dict(os.environ, QUIZ_IMAGES_MIN_ITEMS="10"))
    srv.shutdown()
    assert r.returncode == 0, r.stdout + r.stderr


def hubchip(page):
    return page.evaluate("() => TV.current().root.querySelector('.qz-hubchip').textContent")


def shot(page, name, pause=350):
    page.wait_for_timeout(pause)
    page.screenshot(path=os.path.join(SHOTS, shot_name(name) + ".png"))


JS_TAG = """() => {
  const list = TV.focusables();
  list.forEach((el, i) => { if (!el.hasAttribute('data-tid')) el.setAttribute('data-tid', 't' + (window.__tid = (window.__tid || 0) + 1)); });
  return list.map(el => el.getAttribute('data-tid'));
}"""
JS_CUR = "() => { const f = TV.focused(); return f ? f.getAttribute('data-tid') : null; }"


def cur(page):
    return page.evaluate(JS_CUR)


def screen(page):
    return page.evaluate("() => TV.current().name")


def fid(page):
    return page.evaluate("() => TV.focused() ? TV.focused().getAttribute('data-id') : null")


def press(page, key, n=1, pause=40):
    for _ in range(n):
        page.keyboard.press(key)
        if pause:
            page.wait_for_timeout(pause)


def goto_id(page, data_id, limit=40):
    """Move the focus to [data-id] with real arrow presses, steering by where the target is on screen."""
    js = """(id) => { const t = TV.current().root.querySelector('[data-id="' + id + '"]') || document.querySelector('.tv-dialog-layer [data-id="' + id + '"]');
      const f = TV.focused(); if (!t || !f) return null; const a = f.getBoundingClientRect(), b = t.getBoundingClientRect();
      return [ (b.left + b.right - a.left - a.right) / 2, (b.top + b.bottom - a.top - a.bottom) / 2 ]; }"""
    for _ in range(limit):
        if fid(page) == data_id:
            return True
        d = page.evaluate(js, data_id)
        if d is None:
            return False
        dx, dy = d
        order = []
        horiz = "right" if dx > 0 else "left"
        vert = "down" if dy > 0 else "up"
        order = [vert, horiz] if abs(dy) >= abs(dx) else [horiz, vert]
        moved = False
        for step in order:
            before = cur_id(page)
            page.keyboard.press(ARROWS[step])
            if cur_id(page) != before:
                moved = True
                break
        if not moved:
            return False
    return fid(page) == data_id


def cur_id(page):
    return page.evaluate("() => { const f = TV.focused(); if (!f) return null; const r = f.getBoundingClientRect(); return f.getAttribute('data-id') + '@' + Math.round(r.left) + ',' + Math.round(r.top); }")


def explore(page, label):
    """Walk the focus graph with real arrow presses until every (node, direction) is known."""
    ids = page.evaluate(JS_TAG)
    known = {}
    drifts = 0
    node = cur(page)
    check(node in ids, "%s: something is focused initially" % label)
    start = node
    while True:
        queue, seen, target = [(node, [])], {node}, None
        while queue:
            n, path = queue.pop(0)
            missing = [d for d in ARROWS if d not in known.get(n, {})]
            if missing:
                target = (n, path, missing[0])
                break
            for d, m in known[n].items():
                if m not in seen:
                    seen.add(m)
                    queue.append((m, path + [d]))
        if target is None:
            break
        n, path, d = target
        drift = False
        at = node
        for step in path:
            page.keyboard.press(ARROWS[step])
            now = cur(page)
            if now != known[at][step]:
                known[at][step] = now
                drift = True
                at = now
                break
            at = now
        if drift:
            drifts += 1
            assert drifts < 200, "%s: navigation graph never settles" % label
            node = at
            continue
        page.keyboard.press(ARROWS[d])
        after = cur(page)
        assert after in ids, "%s: focus left the scope (%s)" % (label, after)
        known.setdefault(n, {})[d] = after
        node = after
    visited = set(known.keys())
    check(visited == set(ids), "%s: arrows reach all %d focusables (reached %d)" % (label, len(ids), len(visited)))
    check(page.evaluate("() => document.querySelectorAll('.is-focus').length") == 1, "%s: exactly one .is-focus" % label)
    # walk back; the kit remembers where the focus came from (a wide tile sends Down back to the tile you came up
    # from), so an edge can differ from the one recorded: re-plan from wherever the focus is (a few tries)
    for _try in range(6):
        node = cur(page)
        if node == start:
            break
        queue, seen, way = [(node, [])], {node}, None
        while queue:
            n, path = queue.pop(0)
            if n == start:
                way = path
                break
            for d, m in known.get(n, {}).items():
                if m not in seen:
                    seen.add(m)
                    queue.append((m, path + [d]))
        if way is None:
            break
        at = node
        for step in way:
            page.keyboard.press(ARROWS[step])
            now = cur(page)
            if now != known[at][step]:
                break
            at = now
    check(cur(page) == start, "%s: can walk back to the initial element" % label)
    return known


def small_text(page):
    """Visible text nodes rendered below 28px on the current screen."""
    return page.evaluate("""() => {
      const root = TV.current().root, bad = [];
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode; if (!n.textContent.trim()) continue;
        const el = n.parentElement, cs = getComputedStyle(el);
        if (el.offsetParent === null) continue;
        if (parseFloat(cs.fontSize) < 28) bad.push(n.textContent.trim().slice(0, 30) + ' @' + cs.fontSize);
      }
      return bad;
    }""")


def overflow(page):
    """Elements of the current screen sticking out of the 1920x1080 stage or of the safe area's outer edge."""
    return page.evaluate("""() => {
      const root = TV.current().root, bad = [];
      root.querySelectorAll('*').forEach(el => {
        if (el.offsetParent === null || (function(el){ var sc = el.closest('.tv-scroll'); return !!sc && sc !== el; })(el) || el.closest('.qz-board-rows') || el.closest('.qz-img-zoom') || el.closest('.qz-beam') || el.closest('.qz-confetti') || el.closest('.qz-shine') || el.closest('.qz-studio') || el.classList.contains('qz-beam')) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push(el.className + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.right) + ',' + Math.round(r.bottom));
      });
      return bad;
    }""")
