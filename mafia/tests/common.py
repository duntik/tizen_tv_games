"""Shared helpers for the «Мафия» tests (Playwright, keyboard only on the TV page)."""
import json, os, subprocess, sys, tempfile, time, urllib.request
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
PORT = 8970 if LANG == "en" else 8971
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


def start_hub(tmp, *extra):
    os.makedirs(os.path.join(tmp, "packs"), exist_ok=True)
    cmd = [sys.executable, os.path.join(FAMILY, "party", "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
           "--state", os.path.join(tmp, "state.json"), "--packs-dir", os.path.join(tmp, "packs"),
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
    page.on("pageerror", lambda e: errors.append((name, "PAGEERROR " + str(e))))


def hubchip(page):
    return page.evaluate("() => TV.current().root.querySelector('.mf-hubchip').textContent")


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
        if (el.offsetParent === null || el.closest('.mf-scene')) return;
        const sc = el.parentElement && el.parentElement.closest('.tv-scroll'); if (sc) return;   /* clipped by its scroll box */
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        if (r.left < -1 || r.top < -1 || r.right > 1921 || r.bottom > 1081) bad.push(el.className + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.right) + ',' + Math.round(r.bottom));
      });
      return bad;
    }""")


def scene_bad(page):
    """The scene (sky, skyline, snow) must stay BEHIND the content and never show THROUGH it.
    1. at the centre of every visible text / focusable element of the current screen the topmost element is not part
       of the scene;  2. every element with a background that overlaps the skyline is opaque: background alpha 1 and
       no ancestor (up to the screen) with opacity < 1."""
    return page.evaluate(r"""() => {
      const root = TV.current().root, bad = [], city = document.querySelector('.mf-city');
      if (!city) return bad;
      const C = city.getBoundingClientRect(), scene = document.querySelector('.mf-scene');
      scene.style.pointerEvents = 'auto';      /* elementFromPoint ignores pointer-events:none layers */
      const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && el.offsetParent !== null; };
      const clipped = el => { const sc = el.parentElement && el.parentElement.closest('.tv-scroll'); if (!sc) return false;
        const a = el.getBoundingClientRect(), b = sc.getBoundingClientRect(); return a.top < b.top || a.bottom > b.bottom; };
      const name = el => (el.className && el.className.baseVal === undefined ? el.className : el.tagName) + ' "' + (el.textContent || '').trim().slice(0, 16) + '"';
      root.querySelectorAll('*').forEach(el => {
        if (!vis(el) || clipped(el) || el.closest('.mf-paused:not(.is-on)')) return;
        const r = el.getBoundingClientRect();
        const hasText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
        if (hasText || el.hasAttribute('data-focus')) {
          const x = Math.min(1919, Math.max(0, (r.left + r.right) / 2)), y = Math.min(1079, Math.max(0, (r.top + r.bottom) / 2));
          const top = document.elementFromPoint(x, y);
          if (top && top.closest('.mf-scene')) bad.push('under the scene: ' + name(el));
        }
        if (r.bottom <= C.top || r.top >= C.bottom) return;
        const cs = getComputedStyle(el), bg = cs.backgroundColor, m = /rgba?\(([^)]*)\)/.exec(bg);
        const alpha = m ? (m[1].split(',').length === 4 ? parseFloat(m[1].split(',')[3]) : 1) : 1;
        const hasBg = (m && alpha > 0) || cs.backgroundImage !== 'none';
        if (!hasBg) return;
        if (alpha < 1 && cs.backgroundImage === 'none') { bad.push('see-through background ' + bg + ': ' + name(el)); return; }
        let op = 1, a = el;
        while (a && a !== root) { op *= parseFloat(getComputedStyle(a).opacity); a = a.parentElement; }
        if (op < 0.99) bad.push('opacity ' + op.toFixed(2) + ': ' + name(el));
      });
      scene.style.pointerEvents = '';
      return bad;
    }""")
