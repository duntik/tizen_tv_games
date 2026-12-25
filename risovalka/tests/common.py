"""Shared helpers for the «Рисовалка» tests: keyboard-only TV driving (focus-graph walker from kit/tests/test_demo.py),
a temporary hub on port 8932, emulated iPhones that draw with real touch events (CDP), a pinned page clock."""
import json, math, os, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTY = ROOT.parent / "party"
# BRIEF3: the Russian suites open the page with ?lang=ru (a fresh browser is English); test_english.py uses URL_EN.
URL_EN = (ROOT / "src" / "index.html").as_uri()
URL = URL_EN + "?lang=ru"
SHOTS = ROOT / "shots"
SHOTS.mkdir(exist_ok=True)
PORT = 8932            # test hubs: 8930-8939 only (BRIEF3 task)
HUB = "http://127.0.0.1:%d" % PORT
DEAD_HUB = "http://127.0.0.1:9"          # nothing listens there: «hub unreachable»
OFF_SEASON = "2026-07-01T12:00:00"
IN_SEASON = "2026-12-20T19:00:00"
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
FAST = {"draw": 35, "choose": 20, "reveal": 3, "chainDraw": 14, "chainText": 10}

passed = []
errors = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name, flush=True)


def wait(fn, timeout=8.0, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(step)
    return None


def clock_script(iso):
    """Date runs normally but starts at `iso` (the TV clock decides the New Year mode)."""
    return """(() => { const D = Date, off = new D('%s').getTime() - D.now();
      function F() { if (!arguments.length) return new D(D.now() + off);
        return new (Function.prototype.bind.apply(D, [null].concat([].slice.call(arguments))))(); }
      F.now = function () { return D.now() + off; }; F.UTC = D.UTC; F.parse = D.parse; F.prototype = D.prototype;
      window.Date = F; })();""" % iso


def open_tv(browser, hub=HUB, day=OFF_SEASON, fast=True, store=None, tolerate_hub=False):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('PARTY_URL', %s);" % json.dumps(hub))
    page.add_init_script(clock_script(day))
    if fast:
        page.add_init_script("window.RISO_TEST = %s;" % json.dumps(FAST if fast is True else fast))
    if store:
        page.add_init_script("(() => { const s = %s; for (const k in s) localStorage.setItem(k, s[k]); })();" % json.dumps(store))
    attach(page, tolerate_hub=tolerate_hub)
    page.goto(URL)
    page.wait_for_timeout(300)
    return page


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


def goto_id(page, data_id):
    """Move the focus to the element with this data-id using arrow keys only (BFS over real presses)."""
    if focus_id(page) == data_id:
        return
    page.evaluate(JS_TAG)
    target = page.evaluate("(id) => { const e = document.querySelector('.tv-dialog [data-id=\"' + id + '\"]') || document.querySelector('.tv-screen:not([hidden]) [data-id=\"' + id + '\"]'); return e ? e.getAttribute('data-tid') : null; }", data_id)
    assert target, "no element with data-id=%s" % data_id
    known = {}
    node = cur(page)
    for _ in range(400):
        if node == target:
            return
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


def dialog_pick(page, label):
    """choose a dialog button by its label with arrows + OK"""
    for _ in range(8):
        t = page.evaluate("() => TV.focused() ? TV.focused().textContent : ''")
        if t == label:
            page.keyboard.press("Enter")
            return
        page.keyboard.press("ArrowDown" if page.evaluate("() => !!document.querySelector('.tv-dialog-buttons.is-column, .tv-dialog--column')") else "ArrowRight")
    for d in ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"] * 3:
        if page.evaluate("() => TV.focused() ? TV.focused().textContent : ''") == label:
            page.keyboard.press("Enter")
            return
        page.keyboard.press(d)
    raise AssertionError("no dialog button %s" % label)


def shot(page, name, wait_ms=350):
    page.wait_for_timeout(wait_ms)
    page.screenshot(path=str(SHOTS / (name + ".png")))
    lit = page.evaluate("() => { const f = TV.focused(); return !f || f.classList.contains('is-focus'); }")
    check(lit, "%s: the focused element is highlighted" % name)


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
    """elements of the visible screen that stick out of the 1920x1080 stage"""
    return page.evaluate("""() => {
      const bad = [];
      const scr = document.querySelector('.tv-stage .tv-screen:not([hidden])');
      scr.querySelectorAll('*').forEach(el => {
        if (el.closest('svg')) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push('out:' + el.className);
      });
      return bad;
    }""")


def attach(page, tolerate_hub=False, label="tv"):
    expected = "Scripts may close only the windows that were opened by them"

    def on_console(m):
        if m.type not in ("error", "warning") or expected in m.text:
            return
        if "status of 409" in m.text:          # a late guess after the turn ended: the hub says «stale», by design
            return
        if tolerate_hub and ("ERR_CONNECTION_REFUSED" in m.text or "Failed to load resource" in m.text or "ERR_UNSAFE_PORT" in m.text):
            return
        errors.append("%s console.%s: %s" % (label, m.type, m.text))
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append("%s pageerror: %s" % (label, e)))


def start_hub():
    state = tempfile.mkdtemp(prefix="riso-hub-")
    cmd = [sys.executable, str(PARTY / "server.py"), "--port", str(PORT), "--host", "127.0.0.1",
           "--state", os.path.join(state, "state.json"), "--no-packs"]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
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


# ------------------------------------------------------------------ phones
class Phone(object):
    def __init__(self, browser, code, name):
        self.ctx = browser.new_context(**IPHONE)
        self.page = self.ctx.new_page()
        attach(self.page, tolerate_hub=True, label="phone " + name)
        self.name = name
        self.page.goto(HUB + "/?r=" + code)
        self.page.fill("#name", name)
        self.page.tap("#go")
        self.cdp = self.ctx.new_cdp_session(self.page)

    def text(self):
        try:
            return self.page.inner_text("#app")
        except Exception:
            return ""

    def has(self, t):
        return t.lower() in self.text().lower()

    def canvas(self):
        return self.page.evaluate("() => { const c = document.querySelector('.dpaper canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")

    def stroke(self, pts, pause=0.01):
        """pts in 0..1 canvas fractions; a real touch drag through CDP (pointer events on the canvas)"""
        l, t, w, h = self.canvas()
        xy = [(l + w * x, t + h * y) for x, y in pts]
        self.cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": xy[0][0], "y": xy[0][1]}]})
        for x, y in xy[1:]:
            self.cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
            time.sleep(pause)
        self.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    def circle(self, cx, cy, r, n=24):
        self.stroke([(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n + 1)])

    def line(self, x0, y0, x1, y1, n=12):
        self.stroke([(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n + 1)])

    def guess(self, text):
        self.page.fill("#view input.input", text)
        self.page.press("#view input.input", "Enter")

    def tap_option(self, idx=0):
        self.page.locator(".opts .btn:not([disabled])").nth(idx).tap()

    def shot(self, name):
        self.page.wait_for_timeout(250)
        self.page.screenshot(path=str(SHOTS / (name + ".png")))

    def close(self):
        try:
            self.ctx.close()
        except Exception:
            pass
