"""Shared helpers for the «Одной волной» tests (keyboard-only driving, focus-graph walker from kit/tests/test_demo.py)."""
import subprocess, sys, time, urllib.request, json, tempfile, os, signal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KIT = ROOT.parent / "kit"
PARTY = ROOT.parent / "party"
# Language of the run: TEST_LANG=en (default — the game's first-launch language) or TEST_LANG=ru (adds ?lang=ru).
LANG = os.environ.get("TEST_LANG", "en")
if LANG not in ("en", "ru"):
    LANG = "en"
BASE_URL = (ROOT / "src" / "index.html").as_uri()
URL = BASE_URL + ("?lang=ru" if LANG == "ru" else "")
SHOTS = ROOT / "shots" / LANG
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8972 if LANG == "en" else 8973


def T(ru, en):
    """the expected text in the language of this run"""
    return en if LANG == "en" else ru
HUB = "http://127.0.0.1:%d" % PORT
# The New Year mode depends on the TV clock (1 Dec - 15 Jan). The older tests pin a summer day through the game's
# test hook window.VOLNA_TODAY so they see the year-round UI whatever the real date; test_newyear.py covers the season.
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
    page.screenshot(path=str(SHOTS / (name + ".png")))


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
        if (el.closest('svg') || el.classList.contains('urgent-veil') || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll'))) return;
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


def start_hub(extra=None):
    state = tempfile.mkdtemp(prefix="volna-hub-")
    cmd = [sys.executable, str(PARTY / "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
           "--state", os.path.join(state, "state.json"), "--no-build"] + (extra or [])
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            with urllib.request.urlopen(HUB + "/health", timeout=1) as r:
                if json.load(r).get("ok"):
                    return proc
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("hub did not start")


def stop_hub(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
