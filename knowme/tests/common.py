"""Shared helpers for the «Насколько ты меня знаешь» / How Well Do You Know Me tests (Playwright, keyboard only on the TV page)."""
import json, os, re, subprocess, sys, tempfile, time, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAMILY = os.path.dirname(ROOT)
SRC = os.path.join(ROOT, "src", "index.html")
# Language of the run: TEST_LANG=en (default — the first-launch language) or ru (the page gets ?lang=ru).
LANG = os.environ.get("TEST_LANG", "en")
if LANG not in ("en", "ru"):
    LANG = "en"
LANGQ = "lang=ru&" if LANG == "ru" else ""
SHOTS = os.path.join(ROOT, "shots", LANG)
os.makedirs(SHOTS, exist_ok=True)
PORT = int(os.environ.get("KNOWME_PORT") or (8936 if LANG == "en" else 8937))
HUB = "http://127.0.0.1:%d" % PORT
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
results, errors = [], []


def T(ru, en):
    """the expected text in the language of this run"""
    return en if LANG == "en" else ru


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


CSHARP = os.environ.get("KNOWME_HUB") == "cs"     # KNOWME_HUB=cs: the C# hub of the .tpk shell (shell/test HubTest)
LGHUB = os.environ.get("KNOWME_HUB") == "lg"      # KNOWME_HUB=lg: the JS service hub of the LG .ipk (lg/service, Node)
HUBTEST = os.path.join(FAMILY, "shell", "test", "bin", "Release", "net8.0", "HubTest.dll")


def start_hub(tmp, *extra):
    os.makedirs(os.path.join(tmp, "packs"), exist_ok=True)
    if CSHARP:
        cmd = ["dotnet", HUBTEST, str(PORT), os.path.join(FAMILY, "party"), os.path.join(tmp, "state.json")]
    elif LGHUB:
        cmd = ["node", os.path.join(FAMILY, "lg", "service", "main.js"), "--port", str(PORT), "--res", os.path.join(FAMILY, "party"),
               "--state", os.path.join(tmp, "state.json"), "--data", os.path.join(tmp, "data")]
    else:
        cmd = [sys.executable, os.path.join(FAMILY, "party", "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
               "--state", os.path.join(tmp, "state.json"), "--packs-dir", os.path.join(tmp, "packs"),
               "--data-dir", os.path.join(tmp, "data"), "--no-build"] + list(extra)
    log = os.environ.get("KNOWME_HUBLOG")          # a file for the hub's own output (debugging)
    out = open(log, "a") if log else subprocess.DEVNULL
    p = subprocess.Popen(cmd, stdout=out, stderr=subprocess.STDOUT if log else subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.05)
    p.kill()
    raise RuntimeError("hub did not start")


def serve_static(folder):
    """Serve `folder` over HTTP on a free local port, as the .tpk shell serves a game to its web view
    (http://127.0.0.1:<port>/game/index.html). Headless Chromium keeps a file:// page's localStorage unreliably
    (another page of the same origin, or a reload, may not see the latest writes), so the party test loads the TV
    page this way. Returns the base URL."""
    import functools, http.server, threading
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=folder))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % srv.server_address[1]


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
    page.on("pageerror", lambda e: errors.append((name, "PAGEERROR " + str(e))))


def hubchip(page):
    return page.evaluate("() => TV.current().root.querySelector('.km-hubchip').textContent")


def shot(page, name, pause=350):
    page.wait_for_timeout(pause)
    page.screenshot(path=os.path.join(SHOTS, name + ".png"))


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
      return [ (b.left + b.right - a.left - a.right) / 2, (b.top + b.bottom - a.top - a.bottom) / 2, b.left < a.right && b.right > a.left, b.top < a.bottom && b.bottom > a.top ]; }"""
    for _ in range(limit):
        if fid(page) == data_id:
            return True
        d = page.evaluate(js, data_id)
        if d is None:
            return False
        dx, dy, over_x, over_y = d
        horiz = "right" if dx > 0 else "left"
        vert = "down" if dy > 0 else "up"
        # a target straight above / below (or beside) is reached that way first, however wide it is
        if over_x and not over_y:
            order = [vert, horiz]
        elif over_y and not over_x:
            order = [horiz, vert]
        else:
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
        if (el.offsetParent === null || el.closest('.km-scene') || el.closest('.km-reacts') || el.closest('.km-paused') || el.closest('.km-banner') || el.closest('.km-ann') || el.closest('.km-burst')) return;
        const sc = el.parentElement && el.parentElement.closest('.tv-scroll'); if (sc) return;   /* clipped by its scroll box */
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push(el.className + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.right) + ',' + Math.round(r.bottom));
      });
      return bad;
    }""")


def gfx_checks(page, game, screen_check):
    """the Graphics row of the settings (kit gfx.js): auto -> high -> low -> minimum -> auto, remembered; nothing endless
    animates below high; auto steps down on slow frames; the fps overlay (0 0 0); the telemetry record"""
    js_level = "() => [Gfx.mode(), Gfx.level(), document.documentElement.getAttribute('data-gfx'), document.body.className]"
    m = page.evaluate(js_level)
    rep = page.evaluate("() => Gfx.report()")
    # a busy test machine may already have stepped auto down (that is auto working): then a change says why
    check(m[0] == "auto" and rep["start"] == "high" and ("gfx-" + m[1]) in m[3] and (m[1] == "high" or any(c["why"].startswith("slow") for c in rep["changes"])),
          "graphics: auto, starting at high in a desktop browser", (m, rep["changes"]))
    goto_id(page, "gfx")
    note = lambda: page.evaluate("() => TV.current().root.querySelector('[data-id=gfx] .tv-btn-note').textContent")
    check(re.search(T("авто", "auto"), note()), "graphics: the row says auto and the level", note())
    seen = []
    for want in ("high", "low", "min", "auto"):
        page.keyboard.press("Enter")
        page.wait_for_timeout(120)
        m = page.evaluate(js_level)
        seen.append((m[0], m[1], note()))
        if want == "low":
            page.wait_for_timeout(400)
            n = page.evaluate("() => document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity).length")
            check(n == 0, "graphics low: no endless animation runs on the screen", n)
    check([x[0] for x in seen] == ["high", "low", "min", "auto"] and [x[1] for x in seen] == ["high", "low", "min", "high"],
          "graphics: OK cycles auto -> high -> low -> minimum -> auto", seen)
    check(page.evaluate("() => localStorage.getItem('tv.%s.gfx')" % game) == '"auto"', "graphics: the choice is remembered")
    # after the cool-down of a level change (3 s) with no scene measured, then a scene fed 20 fps frames
    lv = page.evaluate("""() => { Gfx.scene(null); Gfx.setMode('auto'); return new Promise(r => setTimeout(() => { Gfx.scene('test'); setTimeout(() => {
        const a0 = Gfx.level(), t0 = performance.now(); for (let i = 0; i < 120; i++) Gfx.frame(t0 + i * 50);
        const a = Gfx.level(); Gfx.scene(null); Gfx.setMode('auto'); r([a0, a, Gfx.level()]); }, 450); }, 3300)); }""")
    check(lv == ["high", "low", "high"], "graphics auto: 20 fps frames step it down from high to low (the setting puts it back)", lv)
    for _ in range(3):
        page.keyboard.press("Digit0")
    check(wait(lambda: page.evaluate("() => { const o = document.querySelector('.gfx-overlay'); return !!o && o.style.display !== 'none' && /fps/.test(o.textContent); }"), 3),
          "the fps overlay: 0 0 0 on the remote shows it")
    for _ in range(3):
        page.keyboard.press("Digit0")
    check(page.evaluate("() => document.querySelector('.gfx-overlay').style.display") == "none", "0 0 0 again hides it")
    rep = page.evaluate("() => Gfx.report()")
    check(rep["game"] == game and set(rep) >= {"sid", "version", "platform", "ua", "mode", "level", "scenes", "frames"}, "the telemetry record: game, version, platform, quality, scenes", sorted(rep))
    check(screen_check(), "graphics: still on the settings screen")


def perf_post_check(tv, game, version, names=()):
    """the TV page posts its frame-time record to the hub (POST /perf), readable with GET /perf"""
    frames = wait(lambda: tv.evaluate("() => Gfx.report().frames"), 6)
    tv.evaluate("() => Gfx.post()")
    def rec():
        r = json.loads(urllib.request.urlopen(HUB + "/perf?game=" + game, timeout=3).read())
        return [x for x in r.get("records") or [] if x.get("game") == game]
    got = wait(rec, 5)
    ok = bool(got) and got[-1].get("version") == version and got[-1].get("scenes") and got[-1].get("level") in ("high", "low", "min")
    check(frames and ok, "the TV posts its frame times to the hub: GET /perf shows the record (%s, %s)" % (game, version),
          (frames, got[-1] if got else None))
    text = json.dumps(got[-1] if got else {}, ensure_ascii=False)
    check(not [n for n in names if n in text], "the record holds nothing personal (no player names)", [n for n in names if n in text])
    return got[-1] if got else None
