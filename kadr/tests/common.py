"""Shared helpers for the «Кадр» tests (keyboard-only driving, focus-graph walker from kit/tests/test_demo.py)."""
import subprocess, sys, time, urllib.request, json, tempfile, os, signal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KIT = ROOT.parent / "kit"
PARTY = ROOT.parent / "party"
# Language of the run: GAME_LANG=en (default — what a fresh TV shows) or GAME_LANG=ru (the page gets '?lang=ru').
LANG = os.environ.get("GAME_LANG", "en")
EN = LANG == "en"
URL = (ROOT / "src" / "index.html").as_uri() + ("" if EN else "?lang=ru")
SHOTS = ROOT / "shots"
PORT = 8940
TMDB_PORT = 8941
CLOSED_PORT = 8949


def L(ru, en):
    """The expected text for the language of this run."""
    return en if EN else ru


def anyof(text, *opts):
    """Text shown by the hub's phone page itself: accept it in either language (the phone page follows the room)."""
    return any(o in (text or "") for o in opts)


def shot_name(name):
    """Screenshots of both languages: English ones get an '-en' suffix."""
    return name + ("-en" if EN else "")
TMDB = "http://127.0.0.1:%d" % TMDB_PORT
HUB = "http://127.0.0.1:%d" % PORT
# The New Year mode depends on the TV clock (1 Dec - 15 Jan). Tests pin the day through the game's test hook
# window.KADR_TODAY so they never depend on the real date; test_newyear.py covers the season.
OFF_SEASON = "2026-07-01"
IN_SEASON = "2026-12-20"
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}

passed = []
errors = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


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


def focus_text(page):
    return page.evaluate("() => TV.focused() ? TV.focused().textContent : null")


def focus_id(page):
    return page.evaluate("() => TV.focused() ? TV.focused().getAttribute('data-id') : null")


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
    if drifts:
        print("      (%s: %d state-dependent edges re-learned)" % (label, drifts))
    check(visited == set(ids), "%s: arrows reach all %d focusables (reached %d)" % (label, len(ids), len(visited)))
    check(page.evaluate("() => document.querySelectorAll('.is-focus').length") == 1, "%s: exactly one .is-focus" % label)
    queue, seen = [(node, [])], {node}
    while queue:
        n, path = queue.pop(0)
        if n == start:
            for step in path:
                page.keyboard.press(ARROWS[step])
            break
        for d, m in known[n].items():
            if m not in seen:
                seen.add(m)
                queue.append((m, path + [d]))
    check(cur(page) == start, "%s: can walk back to the initial element" % label)
    return known


def goto_id(page, data_id, limit=60):
    """Move the focus to the element with this data-id using arrow keys only (BFS over real presses)."""
    if focus_id(page) == data_id:
        return
    page.evaluate(JS_TAG)
    target = page.evaluate("(id) => { const e = document.querySelector('.tv-screen:not([hidden]) [data-id=\"' + id + '\"], .tv-dialog [data-id=\"' + id + '\"]'); return e ? e.getAttribute('data-tid') : null; }", data_id)
    assert target, "no element with data-id=%s" % data_id
    known = {}
    node = cur(page)
    for _ in range(400):
        if node == target:
            return
        # nearest node with an unexplored direction
        queue, seen, plan = [(node, [])], {node}, None
        while queue:
            n, path = queue.pop(0)
            missing = [d for d in ARROWS if d not in known.get(n, {})]
            if missing:
                plan = (n, path, missing[0]); break
            for d, m in known[n].items():
                if m not in seen:
                    seen.add(m); queue.append((m, path + [d]))
        assert plan, "cannot reach data-id=%s with arrows" % data_id
        n, path, d = plan
        for step in path:
            page.keyboard.press(ARROWS[step])
        page.keyboard.press(ARROWS[d])
        after = cur(page)
        known.setdefault(n, {})[d] = after
        node = after
    raise AssertionError("cannot reach data-id=%s" % data_id)


def ok(page, data_id=None):
    if data_id:
        goto_id(page, data_id)
    page.keyboard.press("Enter")


def shot(page, name, wait=350):
    page.wait_for_timeout(wait)
    page.screenshot(path=str(SHOTS / (shot_name(name) + ".png")))


def small_text(page):
    return page.evaluate("""() => {
      const bad = [];
      document.querySelectorAll('.tv-stage .tv-screen:not([hidden]) *, .tv-dialog *').forEach(el => {
        if (el.closest('svg')) return;
        const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(getComputedStyle(el).fontSize) < 28) bad.push(el.className + ':' + getComputedStyle(el).fontSize);
      });
      return bad;
    }""")


def overflow(page):
    """Elements of the visible screen that stick out of the 1920x1080 stage or whose text is clipped horizontally."""
    return page.evaluate("""() => {
      const bad = [];
      const scr = document.querySelector('.tv-stage .tv-screen:not([hidden])');
      scr.querySelectorAll('*').forEach(el => {
        if (el.closest('svg') || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll'))) return;
        if (el.closest('.film-win') && !el.classList.contains('film-win')) return;   /* the zoomed frame is clipped by its window */
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push('out:' + el.className);
      });
      return bad;
    }""")


def attach(page, tolerate_hub=False):
    expected = "Scripts may close only the windows that were opened by them"

    def on_console(m):
        if m.type not in ("error", "warning") or expected in m.text:
            return
        if tolerate_hub and ("ERR_CONNECTION_REFUSED" in m.text or "Failed to load resource" in m.text):
            return
        errors.append("console.%s: %s" % (m.type, m.text))
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))


def write_config(path, key="testkey", extra=None):
    cfg = {"api_key": key, "api_base": TMDB + "/3", "time_budget_s": 120}
    cfg.update(extra or {})
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cfg, f)
    return path


def start_hub(build=True, key="testkey", data_dir=None, extra=None):
    """Hub on 127.0.0.1:8940 with temporary state; packs from kadr/packs, built against the fake TMDB."""
    tmp = tempfile.mkdtemp(prefix="kadr-hub-")
    env = dict(os.environ)
    env["TMDB_API_BASE"] = TMDB + "/3"   # belt and braces: never the real TMDB from tests
    env["KADR_CONFIG"] = write_config(os.path.join(tmp, "kadr_config.json"), key) if key else os.path.join(tmp, "none.json")
    cmd = [sys.executable, str(PARTY / "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
           "--state", os.path.join(tmp, "state.json"), "--packs-dir", str(ROOT / "packs"),
           "--data-dir", data_dir or os.path.join(tmp, "data"), "--fetch-interval", "0", "--fetch-retries", "1",
           "--rebuild-interval", "1"] + ([] if build else ["--no-build"]) + (extra or [])
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    proc.tmp = tmp
    for _ in range(80):
        try:
            with urllib.request.urlopen(HUB + "/health", timeout=1) as r:
                if json.load(r).get("ok"):
                    return proc
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("hub did not start")


def wait_pack(status=("ok",), timeout=30):
    """Wait until the hub reports kadr_films in one of these states; returns the index entry."""
    end = time.time() + timeout
    entry = None
    while time.time() < end:
        try:
            with urllib.request.urlopen(HUB + "/packs", timeout=2) as r:
                for p in json.load(r).get("packs", []):
                    if p["name"] == "kadr_films":
                        entry = p
            if entry and entry["status"] in status:
                return entry
        except Exception:
            pass
        time.sleep(0.25)
    raise AssertionError("pack never reached %s: %s" % (status, entry))


def start_tmdb():
    proc = subprocess.Popen([sys.executable, str(ROOT / "tests" / "fake_tmdb.py"), str(TMDB_PORT)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(80):
        try:
            with urllib.request.urlopen(TMDB + "/stats", timeout=1) as r:
                json.load(r)
                return proc
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("fake TMDB did not start")


def tmdb_ctl(**kw):
    q = "&".join("%s=%s" % (k, v) for k, v in kw.items())
    with urllib.request.urlopen(TMDB + "/ctl?" + q, timeout=2) as r:
        return json.load(r)


def tmdb_stats():
    with urllib.request.urlopen(TMDB + "/stats", timeout=2) as r:
        return json.load(r)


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


def goto_keep(page, url):
    """Like reload_keep, for a restart with another address."""
    reload_keep(page, url)


def tv_page(browser, day="2026-07-01", hub=True, storage=None, clock=None):
    """The TV page from file://, hub URL pointed at the test hub (or at a closed port), day pinned."""
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script(RESTORE_JS)
    url = HUB if hub else "http://127.0.0.1:%d" % CLOSED_PORT
    init = "window.KADR_TODAY = %s; localStorage.setItem('PARTY_URL', %s);" % (json.dumps(day), json.dumps(url))
    if storage:
        for k, v in storage.items():
            init += "if (!localStorage.getItem(%s)) localStorage.setItem(%s, %s);" % (json.dumps(k), json.dumps(k), json.dumps(json.dumps(v)))
    page.add_init_script(init)
    return ctx, page


def stop_hub(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
