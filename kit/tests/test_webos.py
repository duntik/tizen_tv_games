#!/usr/bin/env python3
"""LG webOS layer of the kit, in Chromium with a webOS shim.

    python3 kit/tests/test_webos.py            # demo + five-letters, quiz, spy, risovalka

What it does:
  * webOS shim: Web0S user agent, window.PalmSystem / window.webOS stubs, window.close recorded.
  * Keys are sent as real keydown/keyup events with the LG key codes (461 Back, 403–406 colours,
    13 OK, arrows, digits).
  * Differential check per game: the same key script is played once as a plain browser
    (Back = Escape, i.e. what the Samsung tests do) and once as webOS (Back = 461); after every
    key the state (screen, depth, dialog, focused text) must be identical.
  * Back / exit on webOS: Back at home opens «Выйти из игры?», Back closes it, «Выйти» calls
    window.close() and then webOS.platformBack() when the page is still alive.
  * Magic Remote pointer: hover focuses, the cursor leaving keeps the focus, a click activates,
    keydown 13 + click (what webOS may send for ONE press) activate exactly once, a DOM change
    under a still cursor does not steal focus, arrows go back to 5-way, cursorStateChange.
  * Kit fixes: a handler that moves focus is not overridden (OK and click); [hidden] beats
    .tv-btn display; wheel scrolls .tv-scroll; hover does not scroll it.
  * Samsung unchanged: Tizen shim -> same registered keys, tizen exit, no pointer layer;
    plain browser -> no pointer layer.
Network is blocked (every http/https request aborted), so no hub is reachable.
"""
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent.parent
GAMES = ["five-letters", "quiz", "spy", "risovalka"]
WEBOS_UA = ("Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/108.0.5359.211 Safari/537.36 WebAppManager")

passed = []
failed = []


def check(cond, name, extra=None):
    if cond:
        passed.append(name)
        print("  ok  " + name)
    else:
        failed.append(name)
        print("  FAIL  " + name + ("  -- %r" % (extra,) if extra is not None else ""))


COMMON = r"""
(function () {
  var seed = 12345;
  Math.random = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
  window.__key = function (code) {
    ['keydown', 'keyup'].forEach(function (type) {
      var e = new KeyboardEvent(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'keyCode', { get: function () { return code; } });
      Object.defineProperty(e, 'which', { get: function () { return code; } });
      (document.activeElement || document.body).dispatchEvent(e);
    });
  };
  window.__snap = function () {
    var c = window.TV && TV.current();
    var f = window.TV && TV.focused();
    return { s: c && c.name, d: c && c.depth, dlg: !!(window.TV && TV.dialogOpen()),
             f: f ? (f.textContent || '').replace(/\s+/g, ' ').slice(0, 50) : null, exited: !!(window.TV && TV.exited) };
  };
})();
"""

WEBOS_SHIM = r"""
window.__calls = { close: 0, platformBack: 0, sysBack: 0 };
window.PalmSystem = { platformBack: function () { window.__calls.sysBack++; }, activate: function () {} };
window.webOS = { platformBack: function () { window.__calls.platformBack++; } };
window.close = function () { window.__calls.close++; };
"""

TIZEN_SHIM = r"""
window.__calls = { reg: [], exit: 0, close: 0 };
window.close = function () { window.__calls.close++; };
window.tizen = {
  tvinputdevice: { registerKey: function (k) { window.__calls.reg.push(k); } },
  application: { getCurrentApplication: function () { return { exit: function () { window.__calls.exit++; } }; } }
};
"""


def open_page(browser, url, platform):
    kw = dict(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    if platform == "webos":
        kw["user_agent"] = WEBOS_UA
    ctx = browser.new_context(**kw)
    ctx.route("**/*", lambda route: route.abort() if route.request.url.startswith("http") else route.continue_())
    ctx.add_init_script(COMMON)
    if platform == "webos":
        ctx.add_init_script(WEBOS_SHIM)
    elif platform == "tizen":
        ctx.add_init_script(TIZEN_SHIM)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(url)
    page.wait_for_timeout(900)
    return ctx, page, errors


def key(page, code, wait=260):
    page.evaluate("c => window.__key(c)", code)
    page.wait_for_timeout(wait)


def snap(page):
    return page.evaluate("window.__snap()")


def center(page, js_el):
    return page.evaluate("""() => { const el = %s; if (!el) return null; const r = el.getBoundingClientRect();
                         return [r.left + r.width / 2, r.top + r.height / 2]; }""" % js_el)


# ------------------------------------------------------------------------------------------ games

SCRIPT = [40, 39, 38, 37, 403, 404, 405, 406, 49, 40, 13, "B", 39, 13, "B", "B", 40, 40, 13, 38, "B", "B", "B"]
SCRIPTS = {"spy": [40, 40, 13, 403, 404, 405, 406, "B", 39, 13, 40, 13, 40, "B", 37, 38, 38, 13, "B", "B", "B"]}


def differential(browser, game):
    url = (ROOT / game / "src" / "index.html").as_uri()
    runs = {}
    for plat, back in (("browser", 27), ("webos", 461)):
        ctx, page, errors = open_page(browser, url, plat)
        states = [snap(page)]
        for k in SCRIPTS.get(game, SCRIPT):
            key(page, back if k == "B" else k)
            states.append(snap(page))
        runs[plat] = (states, errors)
        ctx.close()
    a, b = runs["browser"][0], runs["webos"][0]
    diff = [(i, x, y) for i, (x, y) in enumerate(zip(a, b)) if x != y]
    check(not diff, "%s: same key script, browser (Esc) vs webOS (461): identical states after %d keys" % (game, len(a) - 1),
          diff[:2])
    check(len(set((s["s"], s["d"]) for s in b)) > 1, "%s: the script actually moved between screens" % game,
          [(s["s"], s["d"]) for s in b])
    real = [e for e in runs["webos"][1] if "net::ERR_FAILED" not in e]
    check(not real, "%s: no console errors (webOS run)" % game, real[:3])


def webos_game(browser, game):
    url = (ROOT / game / "src" / "index.html").as_uri()
    ctx, page, errors = open_page(browser, url, "webos")
    check(page.evaluate("TV.platform") == "webos", "%s: TV.platform == 'webos'" % game)
    home = snap(page)
    check(home["d"] == 1 and not home["dlg"], "%s: starts on the home screen" % game, home)

    # --- Back at home -> exit dialog, Back closes it, «Выйти» exits through window.close + platformBack
    key(page, 461)
    s = snap(page)
    title = page.evaluate("(document.querySelector('.tv-dialog-title') || {}).textContent || ''")
    check(s["dlg"] and ("Выйти" in title or "Exit" in title), "%s: 461 at home -> «Выйти из игры?» / “Exit the game?”" % game, (s, title))
    key(page, 461)
    check(not snap(page)["dlg"] and snap(page)["d"] == 1, "%s: 461 closes the exit dialog, still home" % game)
    check(page.evaluate("window.__calls.close") == 0, "%s: nothing closed yet" % game)

    # --- pointer: hover focuses
    focus_before = page.evaluate("TV.focused() && TV.focused().getAttribute('data-tid')")
    page.evaluate("TV.focusables().forEach((el, i) => el.setAttribute('data-tid', 't' + i))")
    n = page.evaluate("TV.focusables().length")
    target = page.evaluate("""() => { const l = TV.focusables(); const f = TV.focused();
        for (let i = l.length - 1; i >= 0; i--) if (l[i] !== f) return l[i].getAttribute('data-tid'); return null; }""")
    check(n >= 2 and target, "%s: home has ≥2 focusables (%d)" % (game, n))
    sel = "document.querySelector('[data-tid=\"%s\"]')" % target
    xy = center(page, sel)
    page.mouse.move(xy[0] - 30, xy[1] - 4)
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(250)
    check(page.evaluate("TV.focused() && TV.focused().getAttribute('data-tid')") == target,
          "%s: hovering a focusable focuses it" % game)
    check(page.evaluate("TV.pointer() && TV.stage().classList.contains('tv-pointer')"), "%s: pointer mode on (.tv-pointer)" % game)

    # --- cursor leaves to empty space: focus stays
    page.mouse.move(6, 540)
    page.wait_for_timeout(150)
    check(page.evaluate("TV.focused() && TV.focused().getAttribute('data-tid')") == target,
          "%s: cursor over empty space keeps the focus (sticky)" % game)

    # --- arrows -> 5-way; a DOM-change mousemove at the same spot does not steal focus
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(100)
    key(page, 38)
    key(page, 40)
    key(page, 37)
    after_keys = page.evaluate("TV.focused() && TV.focused().getAttribute('data-tid')")
    check(not page.evaluate("TV.pointer()"), "%s: an arrow key switches back to 5-way" % game)
    page.evaluate("""([x, y]) => { const el = document.elementFromPoint(x, y);
        el.dispatchEvent(new MouseEvent('mousemove', {bubbles: true, clientX: x, clientY: y}));
        el.dispatchEvent(new MouseEvent('mouseover', {bubbles: true, clientX: x, clientY: y})); }""", xy)
    page.wait_for_timeout(100)
    check(page.evaluate("TV.focused() && TV.focused().getAttribute('data-tid')") == after_keys,
          "%s: mousemove without movement (DOM change under a still cursor) keeps the key focus" % game)

    # --- cursorStateChange
    page.evaluate("document.dispatchEvent(new CustomEvent('cursorStateChange', {detail: {visibility: true}}))")
    check(page.evaluate("TV.pointer()"), "%s: cursorStateChange visible -> pointer mode" % game)
    page.evaluate("document.dispatchEvent(new CustomEvent('cursorStateChange', {detail: {visibility: false}}))")
    check(not page.evaluate("TV.pointer()"), "%s: cursorStateChange hidden -> 5-way" % game)

    # --- one OK press in pointer mode = keydown 13 + click: exactly one activation
    page.evaluate("TV.focus(TV.focusables()[0], true)")
    page.mouse.move(xy[0] - 10, xy[1])
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(150)
    page.evaluate("""(sel) => { window.__acts = 0; const el = document.querySelector(sel);
        el.addEventListener('click', () => { window.__acts++; }); }""", "[data-tid=\"%s\"]" % target)
    page.evaluate("""() => { const e = new KeyboardEvent('keydown', {bubbles: true, cancelable: true});
        Object.defineProperty(e, 'keyCode', {get: () => 13}); document.body.dispatchEvent(e); }""")
    page.mouse.down()
    page.mouse.up()
    page.evaluate("""() => { const e = new KeyboardEvent('keyup', {bubbles: true});
        Object.defineProperty(e, 'keyCode', {get: () => 13}); document.body.dispatchEvent(e); }""")
    page.wait_for_timeout(500)
    acts = page.evaluate("window.__acts")
    after = snap(page)
    check(acts == 1, "%s: keydown 13 + click for one press -> exactly one activation" % game, acts)
    check(after != home or after["dlg"], "%s: the hovered element was activated (state changed)" % game, after)

    # --- back to home with 461 (a dialog first, if any)
    for _ in range(4):
        s = snap(page)
        if s["d"] == 1 and not s["dlg"]:
            break
        key(page, 461, 400)
    s = snap(page)
    check(s["d"] == 1 and not s["dlg"], "%s: 461 returns to the home screen" % game, s)

    # --- a plain click (no keydown) activates once too
    page.evaluate("TV.focusables().forEach((el, i) => el.setAttribute('data-tid', 't' + i))")
    xy = center(page, sel)
    if xy:
        page.mouse.move(xy[0] - 10, xy[1])
        page.mouse.move(xy[0], xy[1])
        page.wait_for_timeout(1700)   # past any swallow window
        page.evaluate("""(sel) => { window.__acts2 = 0; document.querySelector(sel).addEventListener('click', () => { window.__acts2++; }); }""",
                      "[data-tid=\"%s\"]" % target)
        page.mouse.click(xy[0], xy[1])
        page.wait_for_timeout(500)
        check(page.evaluate("window.__acts2") == 1, "%s: a pointer click without keydown activates once" % game)
        for _ in range(4):
            s = snap(page)
            if s["d"] == 1 and not s["dlg"]:
                break
            key(page, 461, 400)

    # --- exit
    page.mouse.move(6, 540)
    key(page, 40)       # 5-way again
    key(page, 461)
    check(snap(page)["dlg"], "%s: 461 at home -> exit dialog again" % game)
    page.evaluate("""() => { const b = document.querySelectorAll('.tv-dialog .tv-btn');
        for (const x of b) if (x.textContent.indexOf('Выйти') >= 0 || x.textContent === 'Exit') TV.focus(x, true); }""")
    key(page, 13, 800)
    calls = page.evaluate("window.__calls")
    check(calls["close"] == 1, "%s: «Выйти» -> window.close()" % game, calls)
    check(calls["platformBack"] == 1 and calls["sysBack"] == 0,
          "%s: page still alive after 0.4 s -> webOS.platformBack() once" % game, calls)
    check(page.evaluate("TV.exited === true"), "%s: TV.exited" % game)
    real = [e for e in errors if "net::ERR_FAILED" not in e]
    check(not real, "%s: no console errors" % game, real[:3])
    ctx.close()


# ------------------------------------------------------------------------------------------ kit

def kit_checks(browser):
    url = (ROOT / "kit" / "demo" / "src" / "index.html").as_uri()

    # Samsung: unchanged registration, tizen exit, no pointer layer
    ctx, page, errors = open_page(browser, url, "tizen")
    check(page.evaluate("TV.platform") == "tizen", "tizen shim: TV.platform == 'tizen'")
    check(page.evaluate("window.__calls.reg") == ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'ColorF0Red', 'ColorF1Green',
                                                  'ColorF2Yellow', 'ColorF3Blue', '0', '1', '2', '3', '4', '5', '6', '7',
                                                  '8', '9', 'Exit'],
          "tizen: the same keys are registered as before", page.evaluate("window.__calls.reg"))
    f0 = page.evaluate("TV.focused().textContent")
    xy = center(page, "TV.focusables()[2]")
    page.mouse.move(xy[0] - 20, xy[1])
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(150)
    check(page.evaluate("TV.focused().textContent") == f0 and not page.evaluate("TV.pointer()"),
          "tizen: no pointer layer (hover does not move the focus)")
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    check(page.evaluate("window.__calls.exit") == 1 and page.evaluate("window.__calls.close") == 0,
          "tizen: «Выйти» -> tizen.application exit", page.evaluate("window.__calls"))
    ctx.close()

    # plain browser: no pointer layer
    ctx, page, errors = open_page(browser, url, "browser")
    check(page.evaluate("TV.platform") == "browser", "browser: TV.platform == 'browser'")
    page.mouse.move(xy[0] - 20, xy[1])
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(150)
    check(page.evaluate("TV.focused().textContent") == f0, "browser: hover does not move the focus")
    ctx.close()

    # webOS demo: kit fixes
    ctx, page, errors = open_page(browser, url, "webos")
    # (a) a click handler that moves the focus is not overridden — OK key and pointer click
    page.evaluate("""() => {
        const root = TV.current().root;
        const box = TV.el('div', 'tv-row', null, root);
        box.style.cssText = 'position:absolute;left:200px;top:880px';
        const a = TV.button('A', () => { TV.focus(b, true); }, '', {id: 'fa'});
        const b = TV.button('B', null, '', {id: 'fb'});
        box.appendChild(a); box.appendChild(b);
        window.__a = a; window.__b = b; TV.focus(a, true); }""")
    key(page, 13)
    check(page.evaluate("TV.focused() === window.__b"), "(a) OK: focus moved by the handler is kept")
    xy = center(page, "window.__a")
    page.mouse.move(xy[0] - 10, xy[1])
    page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(1700)
    page.mouse.click(xy[0], xy[1])
    page.wait_for_timeout(200)
    check(page.evaluate("TV.focused() === window.__b"), "(a) click: focus moved by the handler is kept")
    page.evaluate("""() => { const a = window.__a; let seen = null;
        a.addEventListener('click', () => { seen = TV.focused() === a; }, true); window.__seen = () => seen; }""")
    page.evaluate("TV.focus(window.__b, true)")
    page.mouse.move(xy[0] - 10, xy[1]); page.mouse.move(xy[0], xy[1])
    page.wait_for_timeout(1700)
    page.mouse.click(xy[0], xy[1])
    check(page.evaluate("window.__seen()") is True, "(a) a clicked element is focused before its handlers run")
    # (b) [hidden] beats .tv-btn / .tv-chip display
    disp = page.evaluate("""() => { const b = TV.el('div', 'tv-btn', 'x', TV.current().root); b.hidden = true;
        const c = TV.el('div', 'tv-chip', 'y', TV.current().root); c.setAttribute('hidden', '');
        return [getComputedStyle(b).display, getComputedStyle(c).display]; }""")
    check(disp == ["none", "none"], "(b) [hidden] wins over .tv-btn/.tv-chip display", disp)
    # gallery: wheel scrolls the list, hover does not
    page.evaluate("TV.go('gallery')")
    page.wait_for_timeout(500)
    st0 = page.evaluate("document.querySelector('.gal-list').scrollTop")
    last = center(page, "document.querySelector('.gal-list').lastElementChild")
    lr = page.evaluate("(() => { const r = document.querySelector('.gal-list').getBoundingClientRect(); return [r.top, r.bottom]; })()")
    probe = [last[0], min(last[1], lr[1] - 12)]
    page.mouse.move(probe[0] - 10, probe[1]); page.mouse.move(probe[0], probe[1])
    page.wait_for_timeout(200)
    check(page.evaluate("document.querySelector('.gal-list').scrollTop") == st0,
          "hover focus does not scroll the list under the cursor")
    page.mouse.wheel(0, 300)
    page.wait_for_timeout(200)
    st1 = page.evaluate("document.querySelector('.gal-list').scrollTop")
    check(st1 > st0, "wheel scrolls the .tv-scroll list (%s -> %s)" % (st0, st1))
    # 5-way OK still activates the focused element once (pointer hidden)
    key(page, 40)
    page.evaluate("window.__n = 0; TV.focused().addEventListener('click', () => window.__n++)")
    key(page, 13)
    check(page.evaluate("window.__n") == 1, "5-way OK on webOS: one activation")
    # media / colour keys reach the screen's onKey unchanged
    keys = page.evaluate("""() => { const got = []; const t = TV.current(); const orig = t ? null : null;
        return [TV.KEY.STOP, TV.KEY.REWIND, TV.KEY.FASTFWD, TV.KEY.PLAY, TV.KEY.PAUSE]; }""")
    check(keys == [413, 412, 417, 415, 19], "TV.KEY has LG media codes", keys)
    real = [e for e in errors if "net::ERR_FAILED" not in e]
    check(not real, "kit demo (webOS): no console errors", real[:3])
    ctx.close()


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        print("== kit")
        kit_checks(browser)
        for g in GAMES:
            print("== " + g)
            differential(browser, g)
            webos_game(browser, g)
        browser.close()
    print("\n%d checks, %d failed" % (len(passed) + len(failed), len(failed)))
    for f in failed:
        print("  FAILED: " + f)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
