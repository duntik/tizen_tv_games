"""Shared helpers for the «Своя игра» tests (Playwright, keyboard only on the TV page)."""
import json, os, subprocess, sys, tempfile, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAMILY = os.path.dirname(ROOT)
SRC = os.path.join(ROOT, "src", "index.html")
SHOTS = os.path.join(ROOT, "shots")
PORT = 8942
# Language of the run: GAME_LANG=en (default — what a fresh TV shows) or ru (the page gets '?lang=ru').
LANG = os.environ.get("GAME_LANG", "en")
EN = LANG == "en"


def L(ru, en):
    """The expected text for the language of this run."""
    return en if EN else ru


def anyof(text, *opts):
    """Text of the hub's own phone page: accepted in either language."""
    return any(o.lower() in (text or "").lower() for o in opts)


def shot_name(name):
    return name + ("-en" if EN else "")
HUB = "http://127.0.0.1:%d" % PORT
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


def start_hub(tmp, *extra, packs_dir=None, data_dir=None, env=None):
    cmd = [sys.executable, os.path.join(FAMILY, "party", "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
           "--state", os.path.join(tmp, "state.json"), "--packs-dir", packs_dir or os.path.join(ROOT, "packs"),
           "--data-dir", data_dir or os.path.join(tmp, "data"), "--no-build"] + list(extra)
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=dict(os.environ, **(env or {})))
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
        if r.status == 404 and "/packs/" in r.url:
            return                          # a pack the hub has not built (yet): Party.pack falls back, expected
        if r.status >= 400 and not r.url.endswith("/favicon.ico"):
            errors.append((name, "HTTP %d %s" % (r.status, r.url)))
    page.on("console", on_console)
    page.on("response", on_response)
    page.on("pageerror", lambda e: errors.append((name, "PAGEERROR " + str(e) + " @ " + (getattr(e, "stack", "") or "")[:300])))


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
        if (el.offsetParent === null || el.closest('.ny-layer')) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push(el.className + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.right) + ',' + Math.round(r.bottom));
      });
      return bad;
    }""")


# ------------------------------------------------------------------ «Своя игра» helpers
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
URL = "file://" + SRC + ("" if EN else "?lang=ru")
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


def tv_page(browser, today="2026-07-10", hub=HUB, name="tv", storage=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script(RESTORE_JS)
    watch(page, name)
    page.add_init_script("window.PARTY_URL = %s; window.SVOYA_TODAY = %s;" % (json.dumps(hub), json.dumps(today)))
    page.goto(URL)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    return page


def app(tv, expr):
    return tv.evaluate("() => { const G = SVOYA.G(), L = SVOYA.live(); return (%s); }" % expr)


def join(browser, code, name):
    ctx = browser.new_context(**IPHONE)
    p = ctx.new_page()
    watch(p, "phone-" + name)
    p.goto(HUB + "/?r=" + code)
    p.fill("#name", name)
    p.tap("#go")
    return p


def ptext(p):
    try:
        return p.inner_text("#app")
    except Exception:
        return ""


def has(p, text):
    return text.lower() in ptext(p).lower()


def tap_opt(p, text, timeout=6):
    import re as _re
    rx = _re.compile("^" + _re.escape(text))
    end = time.time() + timeout
    while time.time() < end:
        loc = p.locator(".opts .btn:not([disabled])").filter(has_text=rx)
        try:
            if loc.count():
                loc.first.tap(timeout=1500)
                return True
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("no enabled option «%s» on: %s" % (text, ptext(p)[:200]))


def buzz_ready(p, label=None):
    """the buzzer is enabled and shows `label` («Жми!» after the signal, «Жди сигнала» while reading)"""
    label = label or L("Жми", "Press")
    return p.evaluate("(l) => { const b = document.querySelector('.buzz'); return !!b && !b.disabled && b.textContent.toLowerCase().indexOf(l.toLowerCase()) >= 0; }", label)


def tap_buzz(p, timeout=5, label=None):
    end = time.time() + timeout
    while time.time() < end:
        if buzz_ready(p, label):
            p.locator(".buzz").tap(timeout=1500)
            return True
        time.sleep(0.05)
    raise AssertionError("buzzer not active on: %s" % ptext(p)[:200])


def pshot(p, name):
    p.wait_for_timeout(300)
    p.screenshot(path=os.path.join(SHOTS, shot_name(name) + ".png"))


def focus_text(page):
    return page.evaluate("() => TV.focused() ? TV.focused().textContent.trim() : null")


def dialog_pick(tv, label):
    for key in ["ArrowDown"] * 8 + ["ArrowRight"] * 4 + ["ArrowLeft"] * 8 + ["ArrowUp"] * 8:
        if (focus_text(tv) or "").strip() == label:
            tv.keyboard.press("Enter")
            tv.wait_for_timeout(120)
            return
        tv.keyboard.press(key)
    raise AssertionError("no dialog button «%s» (focus: %s)" % (label, focus_text(tv)))


def go_ok(tv, data_id):
    if not goto_id(tv, data_id):
        raise AssertionError("cannot reach [data-id=%s] (focus %s)" % (data_id, fid(tv)))
    tv.keyboard.press("Enter")
    tv.wait_for_timeout(150)


def make_packs(tmp, english=False):
    """Build the three packs from local fakes into <tmp>/data, so that a hub started with --no-build serves them."""
    import fakes
    data = os.path.join(tmp, "data")
    os.makedirs(data, exist_ok=True)
    folder = os.path.join(tmp, "siq")
    os.makedirs(folder, exist_ok=True)
    fakes.make_siq(os.path.join(folder, "a_v5.siq"), fakes.siq_v5())
    fakes.make_siq(os.path.join(folder, "b_v4.siq"), fakes.siq_v4())
    if english:
        fakes.make_siq(os.path.join(folder, "c_en.siq"), fakes.siq_v5_en())
    srv, url = fakes.start()
    env = dict(os.environ, SVOYA_WD_MIN_THEMES="8", SVOYA_CHGK_URL=url, SVOYA_CHGK_MIN_THEMES="3", SVOYA_SIQ_DIR=folder, SVOYA_FAST="1")
    try:
        for name in ("svoya_wikidata", "svoya_chgk", "svoya_siq"):
            r = subprocess.run([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--packs-dir", os.path.join(ROOT, "packs"),
                                "--data-dir", data, "--build-pack", name, "--out", os.path.join(data, name + ".json"),
                                "--sparql-url", url + "/sparql", "--fetch-interval", "0", "--fetch-retries", "1"],
                               capture_output=True, text=True, env=env)
            assert r.returncode == 0, r.stdout + r.stderr
    finally:
        srv.shutdown()
    return data


def node_qr(png):
    r = subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "decode-qr.js"), png], capture_output=True, text=True)
    return r.stdout.strip()
