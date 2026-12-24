#!/usr/bin/env python3
"""«Танцуем» end-to-end test. Keyboard only, 1920x1080, Chromium.

    python3 dance/tests/test_dance.py

What is real and what is mocked:
- REAL: our TV screens (kit), the loader (src/launcher.js: XHR -> inject -> document.write -> replaceState, direct
  mode with poll-injection), the injected layer (room/*.js as built into src/room.gen.js), the build.
- MOCK: justdancenow.com. tests/mock/server.py serves an invented page on https://127.0.0.1:443 and Chromium maps
  the real host name to it (--host-resolver-rules) with the self-signed certificate ignored, so the code path is the
  one the TV takes. The real site's markup is unknown to us (the sandbox cannot reach it).
- The Tizen widget privilege <access origin="*"> (cross-origin XHR and access to the child window) is emulated with
  --disable-web-security. The browser's user agent is set to a Tizen 10 TV string, so the UA spoof is exercised.
- Autoplay policy «user activation required» is on, so the sound gate is exercised.
"""
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import ssl
import zipfile
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
GAME = HERE.parent
SRC = GAME / "src"
SHOTS = GAME / "shots"
sys.path.insert(0, str(HERE / "mock"))
import server as mock  # noqa: E402

TIZEN_UA = ("Mozilla/5.0 (SMART-TV; LINUX; Tizen 10.0) AppleWebKit/537.36 (KHTML, like Gecko) "
            "120.0.6099.5/10.0 TV Safari/537.36")
ARGS = ["--host-resolver-rules=MAP justdancenow.com 127.0.0.1", "--disable-web-security",
        "--autoplay-policy=document-user-activation-required", "--disable-popup-blocking"]
ENV = {k: v for k, v in os.environ.items() if "proxy" not in k.lower()}   # local traffic only
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}
BEACON_PORT = 8799

passed = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


def stats():
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return json.loads(urllib.request.urlopen("https://127.0.0.1/__stats", context=ctx, timeout=5).read())


def mock_get(path):
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return urllib.request.urlopen("https://127.0.0.1" + path, context=ctx, timeout=5).read()


PUMP = []   # a page whose wait_for_timeout lets Playwright deliver events (popups, close) while we poll


def wait(fn, timeout=8.0, step=0.05, what="condition"):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            last = fn()
            if last:
                return last
        except Exception as e:  # page navigating
            last = e
        try:
            PUMP[-1].wait_for_timeout(int(step * 1000))
        except Exception:
            time.sleep(step)
    raise AssertionError("FAIL: timed out waiting for %s (last=%r)" % (what, last))


# ----------------------------------------------------------------------------- kit focus walker (parent)
JS_TAG = """() => {
  const list = TV.focusables();
  list.forEach((el) => { if (!el.hasAttribute('data-tid')) el.setAttribute('data-tid', 't' + (window.__tid = (window.__tid || 0) + 1)); });
  return list.map(el => el.getAttribute('data-tid'));
}"""
JS_CUR = "() => { const f = TV.focused(); return f ? f.getAttribute('data-tid') : null; }"


def explore(page, label, tag_js=JS_TAG, cur_js=JS_CUR, settle=0.0):
    """Walk the focus graph with real arrow presses until every (node, direction) is known (from kit/tests)."""
    ids = page.evaluate(tag_js)
    cur = lambda: page.evaluate(cur_js)  # noqa: E731
    known = {}
    drifts = 0
    node = cur()
    check(node in ids, "%s: something is focused initially" % label)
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
            if settle:
                time.sleep(settle)
            now = cur()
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
        if settle:
            time.sleep(settle)
        after = cur()
        assert after in ids, "%s: focus left the scope (%s not in %s)" % (label, after, ids)
        known.setdefault(n, {})[d] = after
        node = after
    check(set(known.keys()) == set(ids), "%s: arrows reach all %d focusables (reached %d)" % (label, len(ids), len(known)))
    return known


# ----------------------------------------------------------------------------- the room layer
ROOM_TAG = """() => {
  const N = window.__jdtv.nav; N.invalidate();
  return N.candidates().map(c => { if (!c.e.hasAttribute('data-rtid')) c.e.setAttribute('data-rtid', c.e.id || ('r' + (window.__rtid = (window.__rtid || 0) + 1))); return c.e.getAttribute('data-rtid'); });
}"""
ROOM_CUR = "() => { const c = window.__jdtv.nav.cur; return c ? c.getAttribute('data-rtid') : null; }"


def press_code(page, code):
    """TV keys without a desktop equivalent (colour keys): a keydown with the TV keyCode."""
    page.evaluate("""(code) => {
      const ev = new KeyboardEvent('keydown', {bubbles: true, cancelable: true});
      Object.defineProperty(ev, 'keyCode', {get: () => code});
      Object.defineProperty(ev, 'which', {get: () => code});
      window.dispatchEvent(ev);
    }""", code)


def panel(q):
    return q.evaluate("() => window.__jdtv && window.__jdtv.ui.panel ? window.__jdtv.ui.panel.name : null")


def ring_matches(q):
    return q.evaluate("""() => {
      const N = window.__jdtv.nav, ring = document.querySelector('.jdtv-ring');
      if (!N.cur || !ring || ring.style.display !== 'block') return false;
      const a = N.cur.getBoundingClientRect();
      return Math.abs(a.left - parseFloat(ring.style.left) - 8) < 3 && Math.abs(a.top - parseFloat(ring.style.top) - 8) < 3 &&
        Math.abs(a.width + 16 - parseFloat(ring.style.width)) < 3;
    }""")


def path_to(known, start, goal):
    queue, seen = [(start, [])], {start}
    while queue:
        n, p = queue.pop(0)
        if n == goal:
            return p
        for d, m in known.get(n, {}).items():
            if m not in seen:
                seen.add(m)
                queue.append((m, p + [d]))
    return None


def focus_site(q, known, goal):
    cur = q.evaluate(ROOM_CUR)
    p = path_to(known, cur, goal)
    assert p is not None, "no path %s -> %s" % (cur, goal)
    for d in p:
        q.keyboard.press(ARROWS[d])
    check(q.evaluate(ROOM_CUR) == goal, "spatial nav: walked to #%s" % goal)


# ----------------------------------------------------------------------------- run
def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(GAME / "build.py"), "--dev"], stdout=subprocess.DEVNULL)
    srv = mock.serve(443)
    url = (SRC / "index.html").as_uri()
    beacons = []

    class Beacon(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            from urllib.parse import urlparse, parse_qs
            q = parse_qs(urlparse(self.path).query)
            beacons.append(q.get("m", [""])[0])
            self.send_response(204)
            self.end_headers()

        def log_message(self, *a):
            pass

    bsrv = http.server.ThreadingHTTPServer(("127.0.0.1", BEACON_PORT), Beacon)
    threading.Thread(target=bsrv.serve_forever, daemon=True).start()

    with sync_playwright() as p:
        browser = p.chromium.launch(env=ENV, args=ARGS)

        def new_ctx():
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1,
                                      ignore_https_errors=True, user_agent=TIZEN_UA)
            return ctx

        # start screens with the clock fixed on 24 Dec (festive mode «auto»); the room flow runs on a real clock
        cctx = new_ctx()
        page = cctx.new_page()
        PUMP.append(page)
        page.clock.set_fixed_time(datetime(2026, 12, 24, 19, 30))
        perr, cerr, reqs = [], [], []
        page.on("console", lambda m: perr.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: perr.append(str(e)))
        pops = []

        def hook_child(q):
            q.on("console", lambda m: cerr.append(m.text) if m.type == "error" else None)
            q.on("pageerror", lambda e: cerr.append("pageerror " + str(e)))

        def cur_screen():
            return page.evaluate("() => TV.current().name")

        def open_room(label, shot=None, early_shot=None):
            n0 = len(pops)
            check(cur_screen() == "home", "%s: on the start screen" % label)
            page.evaluate("() => TV.focus('[data-id=open]')")
            page.keyboard.press("Enter")
            q = wait(lambda: pops[n0] if len(pops) > n0 else None, what="child window")
            hook_child(q)
            if early_shot:
                wait(lambda: q.evaluate("() => !!document.querySelector('.jdtv-splash')"), what="layer splash")
                time.sleep(0.3)
                q.wait_for_timeout(350)
                q.screenshot(path=str(SHOTS / early_shot))
            wait(lambda: q.evaluate("() => !!(window.__jdtv && !window.__jdtv.ui.splashOn())"), timeout=15, what="room ready")
            return q

        # ------------------------------------------------------------------ start screen
        print("start screen")
        page.goto(url)
        page.wait_for_timeout(400)
        check(cur_screen() == "home", "home screen first")
        check(page.evaluate("() => TV.focused().getAttribute('data-id')") == "open", "«Открыть комнату» focused first")
        check(page.evaluate("() => document.body.classList.contains('dn-fest')"), "24 Dec: festive mode on (auto)")
        check(page.evaluate("() => document.querySelectorAll('.dn-flake').length") == 36, "snow: 36 flakes")
        check(page.evaluate("() => [...document.querySelectorAll('.dn-qr-img')].every(i => i.naturalWidth > 50)"), "two store QR codes rendered")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "01-home.png"))
        explore(page, "home")
        txt = page.evaluate("() => document.body.innerText")
        check("работает через justdancenow.com" in txt and "Ubisoft" in txt, "home: note about justdancenow.com and Ubisoft")

        print("how to play")
        page.evaluate("() => TV.focus('[data-id=howto]')")
        page.keyboard.press("Enter")
        check(cur_screen() == "howto", "«Как играть» opens")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "02-howto.png"))
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(cur_screen() == "home", "Back from «Как играть» -> home")

        print("settings")
        page.evaluate("() => TV.focus('[data-id=settings]')")
        page.keyboard.press("Enter")
        check(cur_screen() == "settings", "«Настройки» opens")
        explore(page, "settings")
        page.evaluate("() => TV.focus('[data-id=ua]')")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "03-settings.png"))
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('cfg').ua") == "desktop", "UA setting cycles auto -> desktop and is saved")
        page.keyboard.press("Enter")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('cfg').ua") == "auto", "UA setting cycles back to auto")
        page.evaluate("() => TV.focus('[data-id=fest]')")
        page.keyboard.press("Enter")   # auto -> on
        page.keyboard.press("Enter")   # on -> off
        check(not page.evaluate("() => document.body.classList.contains('dn-fest')"), "festive mode off from settings")
        page.keyboard.press("Enter")   # off -> auto
        page.evaluate("() => TV.focus('[data-id=keepLog]')")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('cfg').keepLog") is True, "debug log on")
        page.keyboard.press("Escape")
        check(cur_screen() == "home", "Back from settings -> home")
        page.reload()
        page.wait_for_timeout(300)
        check(page.evaluate("() => TV.store.get('cfg').keepLog") is True, "settings persist across reload")
        check(not perr, "start screens: no console errors %s" % perr[:3])
        cctx.close()

        ctx = new_ctx()
        page = ctx.new_page()
        PUMP.append(page)
        page.on("console", lambda m: perr.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: perr.append(str(e)))
        page.on("request", lambda r: reqs.append(r.url))
        page.goto(url)
        page.evaluate("() => TV.store.set('cfg', {keepLog: true})")
        page.reload()
        page.wait_for_timeout(300)
        ctx.on("page", lambda q: pops.append(q))

        # ------------------------------------------------------------------ room: happy path
        print("room")
        mock_get("/__delay?s=1.5")
        q = open_room("room", early_shot="04-splash.png")
        check(q.url.startswith("https://justdancenow.com/"), "child window is on https://justdancenow.com/ (replaceState worked)")
        check(q.evaluate("() => window.__mockLayerFirst") is True, "layer ran before the site's first script")
        seen = q.evaluate("() => window.__mockSeenUA")
        check("Windows NT 10.0" in seen and "Chrome/120.0.0.0" in seen and "Tizen" not in seen,
              "auto UA: site saw desktop Chrome with the TV engine's version (%s)" % seen)
        check(q.evaluate("() => window.__mockSeenPlatform") == "Win32" and q.evaluate("() => window.__mockSeenUAD") == "Windows/false",
              "platform and userAgentData spoofed too")
        wait(lambda: q.evaluate("() => window.__mockCookie"), what="cookie banner handled")
        check(q.evaluate("() => window.__mockCookie") == "necessary", "cookie banner: «Only necessary» chosen automatically")
        wait(lambda: q.evaluate("() => !!window.__mockFocusTried"), what="site tried to focus its field")
        check(q.evaluate("() => document.activeElement.id !== 'name'"), "IME guard: site's focus() on its text field blocked")
        check(q.evaluate("() => document.getElementById('name') === document.querySelector('[autofocus]')"), "autofocus field present")
        wait(lambda: q.evaluate("() => window.__mockEcho === 'hello ' + window.__mockRoom"), what="ws echo")
        check(True, "WebSocket through the layer's wrapper works (echo received)")
        check(q.evaluate("() => window.__jdtv.probe.wsOpen") == 1, "layer counts the open WebSocket")
        wait(lambda: q.evaluate("() => !!document.querySelector('#nag[data-jdtv-hidden]')"), what="nag hidden")
        check(True, "app-store nag covering the room number hidden")
        code = q.evaluate("() => window.__mockRoom")
        check(q.evaluate("() => window.__jdtv.site.room().code") == code, "room number detected (%s)" % code)
        check(q.evaluate("() => window.__jdtv.site.room().qr.id") == "qr", "QR canvas detected")
        check(q.evaluate("() => window.__mockAudio.state") == "running" and panel(q) is None,
              "opened by a key press: audio allowed, no sound gate")
        check(q.evaluate("() => window.__jdtv.ui.hintOn()"), "hint bar shown after load")
        check(code in q.evaluate("() => document.querySelector('.jdtv-hint').innerText"), "hint bar names the room number")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "06-room-hint.png"))
        check(page.evaluate("() => Launcher.readyAt > 0"), "loader got «ready» from the layer")
        check(cur_screen() == "room", "parent shows the «room» screen under the child")

        # spatial navigation over the site
        print("spatial navigation")
        known = explore(q, "site buttons", tag_js=ROOM_TAG, cur_js=ROOM_CUR) if q.evaluate(ROOM_CUR) else None
        if known is None:
            q.keyboard.press("ArrowDown")
            known = explore(q, "site buttons", tag_js=ROOM_TAG, cur_js=ROOM_CUR)
        ids = q.evaluate(ROOM_TAG)
        check(all(x in ids for x in ["btn-songs", "btn-settings", "btn-full", "lnk-songs", "lnk-ext", "lnk-blank", "name"]),
              "candidates include buttons, role=button, links and the text field (%d)" % len(ids))
        check("pad" not in ids and "qr" not in ids, "plain canvases are not focus targets")
        check(ring_matches(q), "focus ring drawn around the focused element")
        focus_site(q, known, "btn-songs")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "07-room-focus.png"))
        q.keyboard.press("Enter")
        check(q.evaluate("() => window.__mockClicks.indexOf('btn-songs') >= 0"), "OK clicks the site's button")
        focus_site(q, known, "btn-full")
        q.keyboard.press("Enter")
        check(q.evaluate("() => window.__mockClicks.indexOf('btn-full') >= 0"), "OK clicks a role=button div")

        # text field: explicit OK opens it, Back closes it (and does not open our menu)
        focus_site(q, known, "name")
        q.keyboard.press("Enter")
        check(q.evaluate("() => document.activeElement.id") == "name", "OK on the text field focuses it (user's choice)")
        q.keyboard.type("Ann")
        check(q.evaluate("() => document.getElementById('name').value") == "Ann", "typing reaches the field")
        q.keyboard.press("Escape")
        check(q.evaluate("() => document.activeElement.id") != "name" and panel(q) is None, "Back closes the field, no menu")

        # links that leave the site
        focus_site(q, known, "lnk-ext")
        q.keyboard.press("Enter")
        time.sleep(0.3)
        check(q.url.startswith("https://justdancenow.com/") and q.evaluate("() => !!window.__mockReady"), "off-site link blocked, still in the room")
        check("на телефоне" in q.evaluate("() => document.querySelector('.jdtv-toast').textContent"), "toast explains the blocked link")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "08-room-blocked-link.png"))
        focus_site(q, known, "lnk-blank")
        q.keyboard.press("Enter")
        time.sleep(0.3)
        check(len(pops) == 1 and q.evaluate("() => !!window.__mockReady"), "target=_blank link blocked (no new window)")
        check(q.evaluate("() => window.__jdtv.guard.offsite") >= 2, "layer counted the blocked links")

        # Back menu
        print("menu")
        q.keyboard.press("Escape")
        check(panel(q) == "menu", "Back opens our menu (not history.back)")
        check(q.url.startswith("https://justdancenow.com/"), "Back did not leave the page")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "09-menu.png"))
        labels = q.evaluate("() => window.__jdtv.ui.panel.btns.map(b => b.firstChild.textContent)")
        check(labels == ["Продолжить", "Новая комната", "Как подключиться", "Выйти в меню", "Закрыть приложение"], "menu items %s" % labels)
        for i in range(1, 5):
            q.keyboard.press("ArrowDown")
            check(q.evaluate("() => window.__jdtv.ui.panel.i") == i, "menu: ▼ reaches item %d" % i)
        q.keyboard.press("ArrowDown")
        check(q.evaluate("() => window.__jdtv.ui.panel.i") == 4, "menu: ▼ stops at the last item")
        for i in range(4):
            q.keyboard.press("ArrowUp")
        check(q.evaluate("() => window.__jdtv.ui.panel.i") == 0, "menu: ▲ back to «Продолжить»")
        q.keyboard.press("Enter")
        check(panel(q) is None, "«Продолжить» closes the menu")
        q.keyboard.press("Escape")
        q.keyboard.press("ArrowDown")
        q.keyboard.press("ArrowDown")
        q.keyboard.press("Enter")
        check(panel(q) == "help", "«Как подключиться» from the menu")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "10-help.png"))
        check(code in q.evaluate("() => document.querySelector('.jdtv-panel').innerText"), "help shows the room number")
        q.keyboard.press("Escape")
        check(panel(q) is None, "Back closes help")
        press_code(q, 406)
        check(panel(q) == "help", "Blue key opens help")
        q.keyboard.press("Enter")
        check(not q.evaluate("() => window.__jdtv.ui.hintOn()"), "opening a panel hid the hint bar")
        press_code(q, 404)
        check(q.evaluate("() => window.__jdtv.ui.hintOn()"), "Green shows the hint bar")
        press_code(q, 404)
        check(not q.evaluate("() => window.__jdtv.ui.hintOn()"), "Green hides it again")

        # virtual cursor over a canvas control
        print("cursor")
        press_code(q, 405)
        check(q.evaluate("() => window.__jdtv.nav.mode") == "cursor", "Yellow: cursor mode")
        for _ in range(80):
            if q.evaluate("() => window.__jdtv.nav.cx") >= 1530:
                break
            q.keyboard.press("ArrowRight")
            time.sleep(0.25)
        for _ in range(80):
            if q.evaluate("() => window.__jdtv.nav.cy") >= 680:
                break
            q.keyboard.press("ArrowDown")
            time.sleep(0.25)
        cx, cy = q.evaluate("() => [window.__jdtv.nav.cx, window.__jdtv.nav.cy]")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "11-cursor.png"))
        q.keyboard.press("Enter")
        hits = q.evaluate("() => window.__mockPad")
        check(len(hits) == 1, "OK in cursor mode clicks the canvas")
        check(abs(hits[0][0] - (cx - 1300)) <= 1 and abs(hits[0][1] - (cy - 560)) <= 1, "click lands at the cursor (%s vs %s)" % (hits[0], (cx, cy)))
        check(180 <= hits[0][0] <= 380 and 90 <= hits[0][1] <= 210, "the canvas «PLAY» area was hit")
        press_code(q, 405)
        check(q.evaluate("() => window.__jdtv.nav.mode") == "focus", "Yellow again: back to the focus ring")

        # network loss
        print("network")
        ctx.set_offline(True)
        mock_get("/__killws")
        wait(lambda: panel(q) == "net", what="offline screen")
        check("Пропал интернет" in q.evaluate("() => document.querySelector('.jdtv-panel').innerText"), "offline screen text")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "12-offline.png"))
        wait(lambda: q.evaluate("() => window.__mockWsClosed === true"), what="site ws closed")
        ctx.set_offline(False)
        wait(lambda: "Снова онлайн" in (q.evaluate("() => (document.querySelector('.jdtv-panel') || {}).innerText || ''")), what="online screen")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "13-online-again.png"))
        q.keyboard.press("Enter")
        check(panel(q) is None, "«Продолжить» after the network came back")

        # same-site page load goes through the loader and keeps the layer
        print("same-site navigation")
        s0 = stats()
        q.keyboard.press("ArrowDown")
        focus_site(q, explore(q, "site buttons again", tag_js=ROOM_TAG, cur_js=ROOM_CUR), "lnk-songs")
        q.keyboard.press("Enter")
        wait(lambda: q.evaluate("() => !!window.__mockSongs"), what="songs page")
        check(stats()["songs"] == s0["songs"] + 1, "songs page fetched once (by the loader)")
        check(q.url == "https://justdancenow.com/songs" and q.evaluate("() => !!window.__jdtv"), "new page has the layer")
        q.keyboard.press("Escape")
        check(panel(q) == "menu", "Back on the next page: our menu again")
        # «Новая комната» with confirmation
        q.keyboard.press("ArrowDown")
        q.keyboard.press("Enter")
        check(panel(q) == "confirm", "«Новая комната» asks first")
        q.wait_for_timeout(350)
        q.screenshot(path=str(SHOTS / "14-confirm-new-room.png"))
        q.keyboard.press("ArrowRight")
        q.keyboard.press("Enter")
        wait(lambda: q.evaluate("() => !!(window.__mockReady && window.__jdtv && !window.__jdtv.ui.splashOn())"), timeout=15, what="new room")
        check(q.evaluate("() => window.__mockRoom") != code, "new room number after «Новая комната»")
        press_code(q, 403)
        check(panel(q) == "confirm", "Red key: new-room confirmation")
        q.keyboard.press("Enter")   # «Нет» is focused first
        check(panel(q) is None, "«Нет» keeps the room")

        # back to our start screen
        print("leave")
        q.keyboard.press("Escape")
        for _ in range(3):
            q.keyboard.press("ArrowDown")
        q.keyboard.press("Enter")
        wait(lambda: q.is_closed(), what="child closed")
        wait(lambda: cur_screen() == "home", what="home")
        check(True, "«Выйти в меню» closes the room and shows the start screen")
        check(page.evaluate("() => Launcher.app === null"), "loader released the window")

        # «Закрыть приложение»
        page.evaluate("() => { window.__exited = 0; TV.exit = function () { window.__exited++; }; }")
        q = open_room("exit")
        q.keyboard.press("Escape")
        for _ in range(4):
            q.keyboard.press("ArrowDown")
        q.keyboard.press("Enter")
        wait(lambda: page.evaluate("() => window.__exited") == 1, what="exit")
        wait(lambda: q.is_closed(), what="child closed on exit")
        check(True, "«Закрыть приложение»: child closed and the app exits")
        page.evaluate("() => TV.home()")

        # the debug log was kept (setting on)
        lines = page.evaluate("() => Launcher.lines.join('\\n')")
        check("room [" in lines and "ws open" in lines, "debug log has the layer's lines")
        page.evaluate("() => TV.focus('[data-id=settings]')")
        page.keyboard.press("Enter")
        page.evaluate("() => TV.focus('[data-id=showlog]')")
        page.keyboard.press("Enter")
        check(cur_screen() == "log", "log screen opens")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "15-log.png"))
        page.keyboard.press("Escape")
        page.keyboard.press("Escape")
        check(cur_screen() == "home", "back home from the log")

        check(not perr, "parent page: no console errors %s" % perr[:3])
        bad = [e for e in cerr if "ERR_INTERNET_DISCONNECTED" not in e and "ERR_NETWORK_CHANGED" not in e]
        check(not bad, "room pages: no console errors besides the planned offline ones %s" % bad[:3])
        offsite = [u for u in reqs if not (u.startswith("file:") or u.startswith("data:") or u.startswith("https://justdancenow.com/"))]
        check(not offsite, "parent: requests only to justdancenow.com %s" % offsite[:3])

        # ------------------------------------------------------------------ failure to open
        print("open failure")
        ctx.route("https://justdancenow.com/**", lambda r: r.abort("internetdisconnected"))
        page.evaluate("() => TV.focus('[data-id=open]')")
        page.keyboard.press("Enter")
        wait(lambda: cur_screen() == "fail", what="fail screen")
        check("Нет связи" in page.evaluate("() => document.body.innerText"), "fail screen: no connection")
        wait(lambda: pops[-1].is_closed(), what="child closed after failure")
        check(True, "child window closed after the failure")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "16-fail.png"))
        explore(page, "fail")
        ctx.unroute("https://justdancenow.com/**")
        page.evaluate("() => TV.focus('[data-id=retry]')")
        n0 = len(pops)
        page.keyboard.press("Enter")
        q = wait(lambda: pops[n0] if len(pops) > n0 else None, what="retry window")
        wait(lambda: q.evaluate("() => !!(window.__jdtv && !window.__jdtv.ui.splashOn())"), timeout=15, what="room after retry")
        check(True, "«Повторить» opens the room once the network is back")
        page.evaluate("() => { Launcher.stop(); TV.home(); }")
        ctx.close()

        # ------------------------------------------------------------------ UA modes, direct mode
        def fresh(cfg):
            c = new_ctx()
            pg = c.new_page()
            PUMP.append(pg)
            pg.goto(url)
            pg.evaluate("(cfg) => { TV.store.set('cfg', cfg); }", cfg)
            pg.reload()
            pg.wait_for_timeout(300)
            ps = []
            c.on("page", lambda x: ps.append(x))
            pg.keyboard.press("Enter")
            x = wait(lambda: ps[0] if ps else None, what="child")
            return c, pg, x

        print("UA modes")
        mock_get("/__delay?s=0.2")
        c, pg, x = fresh({"ua": "desktop"})
        wait(lambda: x.evaluate("() => !!window.__mockReady"), what="mock ready")
        check("Chrome/131.0.0.0" in x.evaluate("() => window.__mockSeenUA"), "UA «desktop»: fixed Chrome 131")
        c.close()
        c, pg, x = fresh({"ua": "tv", "splashMax": 2500})
        wait(lambda: x.evaluate("() => !!window.__mockUnsupported"), what="unsupported page")
        check("Tizen" in x.evaluate("() => window.__mockSeenUA"), "UA «tv»: the site sees the real TV agent")
        wait(lambda: not x.evaluate("() => window.__jdtv.ui.splashOn()"), timeout=6, what="splash timeout")
        check(True, "no room found: the splash gives up after splashMax and shows the page")
        x.wait_for_timeout(350)
        x.screenshot(path=str(SHOTS / "17-ua-tv-unsupported.png"))
        c.close()

        print("sound gate")
        # the site's AudioContext stays suspended (autoplay refused): simulated by the mock, because headless Chromium
        # gives the popup a user activation and never refuses here
        c = new_ctx()
        pg = c.new_page()
        PUMP.append(pg)
        pg.goto(url)
        pg.wait_for_timeout(300)
        ps = []
        c.on("page", lambda x: ps.append(x))
        mock_get("/__audio?v=suspend")
        pg.evaluate("() => { TV.focus('[data-id=open]'); TV.press(TV.KEY.OK); }")
        x = wait(lambda: ps[0] if ps else None, what="child")
        wait(lambda: panel(x) == "sound", timeout=10, what="sound gate")
        mock_get("/__audio?v=off")
        check(x.evaluate("() => window.__mockAudio.state") == "suspended", "audio suspended before the gate")
        x.wait_for_timeout(350)
        x.screenshot(path=str(SHOTS / "05-sound-gate.png"))
        x.keyboard.press("Enter")
        wait(lambda: x.evaluate("() => window.__mockAudio.state") == "running", what="audio running")
        check(panel(x) is None, "OK on «Включаем звук»: audio resumed, gate closed")
        c.close()

        print("direct mode")
        mock_get("/__csp?v=0")
        c, pg, x = fresh({"mode": "direct"})
        wait(lambda: pg.evaluate("() => Launcher.lines.join(' ')").find("direct https://justdancenow.com/") >= 0, what="direct navigation")
        check(True, "direct mode: real navigation first")
        # desktop Chromium keeps a navigated cross-origin child out of the opener's reach (as the TV may do);
        # the loader then falls back to write mode within ~2.5 s
        wait(lambda: x.evaluate("() => !!(window.__jdtv && window.__mockReady && !window.__jdtv.ui.splashOn())"), timeout=15, what="room after fallback")
        lines = pg.evaluate("() => Launcher.lines.join('\\n')")
        if "direct mode denied -> write mode" in lines:
            check(x.evaluate("() => window.__jdtvWritten === true"), "direct mode denied -> fell back to write mode, room works")
        else:
            check(x.evaluate("() => !window.__jdtvWritten"), "direct mode: layer added by the poll")
        wait(lambda: x.evaluate("() => window.__mockCookie") == "necessary", what="cookie after direct/fallback")
        check(True, "cookie banner handled after the direct-mode attempt")
        c.close()
        mock_get("/__csp?v=1")

        # ------------------------------------------------------------------ debug build beacons
        print("debug beacons")
        tmp = Path("/tmp/dance-debug-src")
        if tmp.exists():
            shutil.rmtree(str(tmp))
        shutil.copytree(str(SRC), str(tmp))
        gen = (tmp / "room.gen.js").read_text(encoding="utf-8")
        gen = re.sub(r'var DANCE_DEBUG = ".*";', 'var DANCE_DEBUG = "http://127.0.0.1:%d";' % BEACON_PORT, gen)
        (tmp / "room.gen.js").write_text(gen, encoding="utf-8")
        c = new_ctx()
        pg = c.new_page()
        PUMP.append(pg)
        ps = []
        c.on("page", lambda x: ps.append(x))
        pg.goto((tmp / "index.html").as_uri())
        pg.wait_for_timeout(300)
        pg.keyboard.press("Enter")
        x = wait(lambda: ps[0] if ps else None, what="child")
        wait(lambda: any("== report 3s" in b for b in beacons), timeout=10, what="3 s report")
        time.sleep(0.8)
        allb = "\n".join(beacons)
        for needle, what in [("ua mode=auto applied=true", "UA mode + applied"), ("seen=Mozilla/5.0 (Windows", "UA seen by the site"),
                             ("ua real=Mozilla/5.0 (SMART-TV", "real TV UA"), ("ws open wss://justdancenow.com/ws", "WebSocket open"),
                             ("clickables ", "clickable summary"), ("  button#btn-songs", "clickable list"),
                             ("video video#v", "video element state"), ("canvas canvas#qr", "canvases"),
                             ("room code=4", "room number found"), ("cookie: clicked", "cookie action"),
                             ("ime: blocked site focus()", "IME block"), ("AudioContext created state=suspended", "audio state"),
                             ("body text:", "page text")]:
            check(needle in allb, "beacon: %s" % what)
        print("      (%d beacon lines; sample:)" % len(beacons))
        for b in beacons[:6]:
            print("        " + b[:150])
        c.close()
        browser.close()

    # ------------------------------------------------------------------ ES5 + build
    print("ES5 + build")
    files = [GAME / "dist" / "room-bundle.js", SRC / "launcher.js", SRC / "app.js"]
    out = subprocess.run(["node", "-e", """
const acorn = require('/opt/npm-tools/node_modules/acorn'); const fs = require('fs'); let bad = 0;
for (const f of process.argv.slice(1)) { try { acorn.parse(fs.readFileSync(f, 'utf8'), {ecmaVersion: 5}); } catch (e) { bad++; console.log(f + ': ' + e.message); } }
process.exit(bad);"""] + [str(f) for f in files], capture_output=True, text=True)
    check(out.returncode == 0, "ES5 (acorn ecmaVersion 5): injected bundle, launcher, app %s" % out.stdout.strip())
    b = subprocess.run([sys.executable, str(GAME / "build.py")], capture_output=True, text=True)
    check(b.returncode == 0, "build.py makes the .wgt " + b.stdout.strip().splitlines()[-1] if b.stdout else b.stderr)
    with zipfile.ZipFile(str(GAME / "dist" / "TancuemJDN.wgt")) as z:
        names = z.namelist()
        cfgx = z.read("config.xml").decode("utf-8")
        genw = z.read("room.gen.js").decode("utf-8")
    check(names[0] == "config.xml" and all(n in names for n in ["index.html", "icon.png", "tvkit.js", "tvkit.css", "qrcode.js",
                                                              "room.gen.js", "launcher.js", "app.js", "game.css"]), "wgt contents %s" % names)
    check("http://tizen.org/privilege/power" in cfgx and "allow-navigation" not in cfgx and 'id="http://tvgames.local/TancuemJDN"' in cfgx,
          "config.xml: power privilege, no allow-navigation, id TancuemJDN")
    check('var DANCE_DEBUG = "";' in genw, "release build has no debug address")
    try:
        srv.shutdown()
        bsrv.shutdown()
    except Exception:
        pass
    print("\nALL %d CHECKS PASSED" % len(passed))


if __name__ == "__main__":
    main()
