#!/usr/bin/env python3
"""End-to-end test of the kit through the demo game. Keyboard only.

    python3 tests/test_demo.py            # run + write screenshots to shots/

Opens demo/src/index.html from file:// at 1920x1080 and drives it with
ArrowLeft/Right/Up/Down, Enter and Escape (= Back).
"""
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

KIT = Path(__file__).resolve().parent.parent
URL = (KIT / "demo" / "src" / "index.html").as_uri() + "?lang=ru"   # the demo is Russian; English: test_lang.py
SHOTS = KIT / "shots"
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}

passed = []
errors = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = imul(t ^ (t >> 15), t | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        t &= 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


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


def explore(page, label):
    """Walk the focus graph with real arrow presses until every (node, direction) is known."""
    ids = page.evaluate(JS_TAG)
    known = {}
    drifts = 0
    node = cur(page)
    check(node in ids, "%s: something is focused initially" % label)
    start = node
    while True:
        # BFS over known edges for the nearest node with an unexplored direction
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
                # state-dependent edge (e.g. a scrolled list changes what is nearest): re-learn it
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
    # exactly one .is-focus at all times
    check(page.evaluate("() => document.querySelectorAll('.is-focus').length") == 1, "%s: exactly one .is-focus" % label)
    # walk back to where we started so later steps are predictable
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


def shot(page, name):
    page.wait_for_timeout(350)   # let 120–250 ms transitions finish
    page.screenshot(path=str(SHOTS / (name + ".png")))


def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(KIT / "demo")])

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        # window.close() is refused by a desktop browser for a tab it did not open: expected off-TV
        expected = "Scripts may close only the windows that were opened by them"
        page.on("console", lambda m: errors.append("console.%s: %s" % (m.type, m.text))
                if m.type in ("error", "warning") and expected not in m.text else None)
        page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
        page.on("requestfailed", lambda r: errors.append("requestfailed: %s" % r.url))
        requests = []
        page.on("request", lambda r: requests.append(r.url))

        page.goto(URL)
        page.evaluate("() => localStorage.clear()")
        page.reload()

        print("stage")
        box = page.evaluate("() => { const r = document.querySelector('.tv-stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
        check(box == [0, 0, 1920, 1080], "stage is exactly 1920x1080 at 1:1")
        check(all(u.startswith("file://") for u in requests), "no network requests (only file://)")
        small = page.evaluate("""() => {
          const bad = [];
          document.querySelectorAll('.tv-stage *').forEach(el => {
            const own = Array.prototype.some.call(el.childNodes, n => n.nodeType === 3 && n.textContent.trim());
            if (own && parseFloat(getComputedStyle(el).fontSize) < 28) bad.push(el.className + ':' + getComputedStyle(el).fontSize);
          });
          return bad;
        }""")
        check(small == [], "home: no text below 28px %s" % small)

        print("home")
        check(screen(page) == "home", "starts on home")
        check("Играть" in focus_text(page), "data-autofocus picks «Играть»")
        shot(page, "01-home")
        explore(page, "home")
        page.keyboard.press("ArrowLeft")
        check("Игра дня" in focus_text(page), "data-wrap: Left from the first column wraps to the last")
        page.keyboard.press("ArrowRight")
        check("Играть" in focus_text(page), "data-wrap: Right wraps back")

        print("exit dialog")
        page.keyboard.press("ArrowDown")           # Компоненты
        check("Компоненты" in focus_text(page), "Down moves to «Компоненты»")
        page.keyboard.press("Escape")
        check(page.evaluate("() => TV.dialogOpen()"), "Back at the root opens a dialog")
        check(page.inner_text(".tv-dialog-title") == "Выйти из игры?", "dialog asks «Выйти из игры?»")
        check(focus_text(page) == "Остаться", "dialog focuses the safe button")
        shot(page, "02-exit-dialog")
        page.evaluate(JS_TAG)
        seen = set()
        for key in ["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowLeft"]:
            page.keyboard.press(key)
            seen.add(focus_text(page))
            assert page.evaluate("() => !!TV.focused() && document.querySelector('.tv-dialog').contains(TV.focused())"), "focus escaped the dialog"
        check(seen == {"Остаться", "Выйти"}, "dialog traps focus (only its 2 buttons reachable)")
        page.keyboard.press("Escape")
        check(not page.evaluate("() => TV.dialogOpen()"), "Back closes the dialog")
        check("Компоненты" in focus_text(page), "focus returns to the element under the dialog")
        check(not page.evaluate("() => !!TV.exited"), "closing the dialog does not exit")
        page.keyboard.press("Escape")
        page.keyboard.press("ArrowRight")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.exited === true"), "«Выйти» calls TV.exit()")
        page.evaluate("() => { TV.exited = false; }")

        print("sound + store")
        page.keyboard.press("ArrowRight")           # Звук
        check("Звук" in focus_text(page), "Right moves to «Звук»")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is False, "OK on «Звук» mutes")
        check(page.locator(".tv-toast").count() == 1, "toast is shown")
        check(page.evaluate("() => localStorage.getItem('tv.tvkit-demo.tvkit.sound')") == "false", "mute persisted with the game prefix")
        page.wait_for_timeout(2800)
        check(page.locator(".tv-toast").count() == 0, "toast disappears by itself")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is True, "OK again unmutes")

        print("gallery")
        page.wait_for_timeout(2800)                 # let the toast go before the screenshots
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("Enter")
        check(screen(page) == "gallery", "OK on «Компоненты» opens the gallery")
        check(focus_text(page) == "Диалог", "gallery autofocus")
        shot(page, "03-gallery")
        explore(page, "gallery")
        check(page.evaluate("() => !Array.prototype.some.call(document.querySelectorAll('[data-disabled]'), e => e.classList.contains('is-focus'))"), "disabled button is skipped")
        check(focus_text(page) == "Диалог", "back on «Диалог»")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.dialogOpen()"), "OK opens the dialog")
        shot(page, "04-gallery-dialog")
        explore(page, "dialog")
        page.keyboard.press("ArrowRight")
        page.keyboard.press("Enter")
        check(not page.evaluate("() => TV.dialogOpen()"), "picking a dialog button closes it")
        check("начать заново" in page.inner_text(".tv-toast"), "dialog button onPick ran")
        shot(page, "05-gallery-toast")
        check(focus_text(page) == "Диалог", "focus restored after the dialog")

        # chips + store
        page.keyboard.press("ArrowDown")
        check(focus_text(page) == "Легко", "Down from buttons to chips")
        page.keyboard.press("ArrowLeft")
        check(focus_text(page) == "Эксперт", "chips wrap on x (data-wrap=\"x\")")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.store.get('level')") == 3, "store.set / store.get round-trip")
        check(page.evaluate("() => localStorage.getItem('tv.tvkit-demo.level')") == "3", "store uses the tv.<id>. prefix")

        # auto-repeat: OK must not repeat, arrows must
        page.keyboard.press("ArrowDown")
        check(focus_text(page) in list("КИНОЁЖ") + ["✕ Стереть"], "Down from chips to keyboard keys (%s)" % focus_text(page))
        letter = focus_text(page)
        if len(letter) == 1:
            for _ in range(4):
                page.keyboard.down("Enter")      # 2nd+ keydown without keyup = auto-repeat
            page.keyboard.up("Enter")
            check(page.inner_text(".gal-main .tv-label") == letter, "held OK fires once (auto-repeat ignored)")
            page.keyboard.press("Enter")
            check(page.inner_text(".gal-main .tv-label") == letter * 2, "a fresh OK press fires again")
        shot(page, "06-gallery-keys")

        # list: arrow repeat + scrolling keeps the focused item visible
        for _ in range(8):
            page.keyboard.press("ArrowRight")
        check(page.evaluate("() => !!document.querySelector('.gal-list .is-focus')"), "Right reaches the list")
        first = focus_text(page)
        for _ in range(12):
            page.keyboard.down("ArrowDown")     # held arrow: repeats are allowed
        page.keyboard.up("ArrowDown")
        check(focus_text(page).startswith("Вьетнам") or focus_text(page).startswith("Ханой"), "held arrow auto-repeats to the last list item (%s)" % focus_text(page))
        vis = page.evaluate("""() => { const f = TV.focused().getBoundingClientRect(); const c = document.querySelector('.gal-list').getBoundingClientRect();
                               return f.top >= c.top && f.bottom <= c.bottom; }""")
        check(vis, "scroll container keeps the focused item fully visible")
        shot(page, "07-gallery-list-scrolled")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back pops to home")
        check("Компоненты" in focus_text(page), "home remembers its last focus")
        check(page.evaluate("() => document.querySelectorAll('.tv-screen').length") == 1, "popped screen is removed from the DOM")

        print("game")
        page.keyboard.press("ArrowUp")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "OK on «Играть» starts the game")
        shot(page, "08-game-question")
        explore(page, "game")
        check(page.locator(".q-answers .tv-tile").count() == 4, "4 answers")
        # answer with a digit key (screen onKey gets first refusal)
        page.keyboard.press("2")
        check(page.locator(".q-answers .is-good").count() == 1, "digit key answers; right answer is marked")
        before = page.inner_text(".q-text .tv-eyebrow")
        page.keyboard.press("Enter"); page.keyboard.press("ArrowRight")
        check(page.locator(".tv-step.is-good, .tv-step.is-bad").count() == 1, "keys are swallowed during the reveal")
        shot(page, "09-game-answered")
        page.wait_for_timeout(1500)
        check(page.inner_text(".q-text .tv-eyebrow") != before, "TV.after advances to the next question")
        # let the timer run out on question 2
        page.wait_for_timeout(10500)
        check(page.evaluate("() => document.querySelector('.tv-num').classList.contains('is-urgent')"), "countdown ticks and turns urgent")
        shot(page, "10-game-urgent")
        page.wait_for_timeout(5200)
        check(page.locator(".tv-step.is-good, .tv-step.is-bad").count() >= 2, "countdown onDone fired (time out counts as an answer)")
        page.wait_for_timeout(1500)
        # answer the rest correctly with arrows + OK
        for _ in range(3):
            page.wait_for_selector(".q-answers .tv-tile:not(.is-dim):not(.is-good):not(.is-bad)")
            idx = page.evaluate("""() => { const q = document.querySelector('.q-text h1').textContent.replace('Столица ', '').replace('?', '');
                const right = CAPITALS.filter(c => c[0] === q)[0][1];
                return Array.prototype.map.call(document.querySelectorAll('.q-answers .tv-tile'), t => t.getAttribute('data-value')).indexOf(right); }""")
            if idx % 2 == 1:
                page.keyboard.press("ArrowRight")
            if idx >= 2:
                page.keyboard.press("ArrowDown")
            page.keyboard.press("Enter")
            page.wait_for_timeout(1500)
        check(screen(page) == "result", "after 5 questions the result screen replaces the game")
        check(page.evaluate("() => TV.current().depth") == 2, "TV.replace keeps the stack depth")
        shot(page, "11-result")
        explore(page, "result")
        score = int(page.evaluate("() => TV.current().params.score"))
        check(score >= 3, "score counted (%d)" % score)
        check(page.evaluate("() => TV.store.get('best')") == score, "record stored")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from the result goes to home, not into the finished game")

        print("timers stop when the screen hides")
        page.keyboard.press("Enter")
        check(screen(page) == "game", "new game started")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back leaves the game")
        fired = page.evaluate("""() => new Promise(res => {
            let n = 0; TV.go('gallery'); TV.countdown(1, null, () => { n += 1; }); TV.after(300, () => { n += 10; }); TV.every(200, () => { n += 100; });
            TV.back(); setTimeout(() => res(n), 1600); })""")
        check(fired == 0, "countdown / after / every created on a screen never fire after it hides")

        print("persistence across reload")
        page.reload()
        check(str(score) + " из 5" in page.inner_text(".tv-header-right"), "record survives a reload (localStorage)")
        check(page.evaluate("() => TV.store.get('level')") == 3, "other stored value survives a reload")
        check(page.evaluate("() => TV.store.get('nope', 'dflt')") == "dflt", "store.get returns the fallback")

        print("rng / day number")
        ref = mulberry32(42)
        want = [ref() for _ in range(5)]
        got = page.evaluate("() => { const r = TV.rng(42); return [r(), r(), r(), r(), r()]; }")
        check(got == want, "TV.rng(42) matches the reference mulberry32")
        check(page.evaluate("() => { const a = TV.rng('x1'), b = TV.rng('x1'); return a() === b() && a() === b(); }"), "string seeds are deterministic")
        check(page.evaluate("() => JSON.stringify(TV.shuffle([1,2,3,4,5,6,7,8], TV.rng(7))) === JSON.stringify(TV.shuffle([1,2,3,4,5,6,7,8], TV.rng(7)))"), "TV.shuffle is deterministic with a seeded rng")
        check(page.evaluate("() => { const a = [1,2,3]; TV.shuffle(a, TV.rng(1)); return a.join() === '1,2,3'; }"), "TV.shuffle does not mutate its input")
        check(page.evaluate("() => TV.pick(['a','b','c'], TV.rng(5)) === TV.pick(['a','b','c'], TV.rng(5))"), "TV.pick is deterministic")
        check(page.evaluate("() => TV.dayNumber(new Date(2026, 0, 1, 0, 5))") == 0, "dayNumber(2026-01-01) = 0")
        check(page.evaluate("() => TV.dayNumber(new Date(2026, 0, 1, 23, 55))") == 0, "dayNumber is stable within a day")
        check(page.evaluate("() => TV.dayNumber(new Date(2026, 11, 19, 12, 0))") == 352, "dayNumber(2026-12-19) = 352")

        # daily game is the same on every start
        def daily():
            page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
            r = page.evaluate("() => [document.querySelector('.q-text h1').textContent].concat(Array.prototype.map.call(document.querySelectorAll('.q-answers .tv-tile-title'), e => e.textContent))")
            page.keyboard.press("Escape"); page.keyboard.press("ArrowLeft")
            return r
        a, b = daily(), daily()
        check(a == b and len(a) == 5, "«Игра дня» is identical on every start: %s" % a[0])

        print("TV keys")
        check(page.evaluate("() => TV.KEY.BACK === 10009 && TV.KEY.EXIT === 10182 && TV.KEY.OK === 13 && TV.KEY.RED === 403 && TV.KEY.PLAYPAUSE === 10252 && TV.KEY.PLAY === 415 && TV.KEY.PAUSE === 19")
              , "TV.KEY constants")
        fire = "(code) => { const ev = new KeyboardEvent('keydown', {bubbles: true, cancelable: true}); Object.defineProperty(ev, 'keyCode', {get: () => code}); document.dispatchEvent(ev); const up = new KeyboardEvent('keyup', {bubbles: true}); Object.defineProperty(up, 'keyCode', {get: () => code}); document.dispatchEvent(up); return ev.defaultPrevented; }"
        page.keyboard.press("ArrowDown"); page.keyboard.press("Enter")
        check(screen(page) == "gallery", "in gallery")
        check(page.evaluate(fire, 403) is True and "Красная" in page.inner_text(".tv-toast"), "colour key 403 reaches screen.onKey and is preventDefault-ed")
        check(page.evaluate(fire, 404) is True and page.evaluate("() => TV.dialogOpen()"), "green key 404 opens the dialog")
        check(page.evaluate(fire, 10009) is True and not page.evaluate("() => TV.dialogOpen()"), "Tizen BACK 10009 closes the dialog")
        check(page.evaluate(fire, 65) is False, "unhandled keys are not preventDefault-ed")
        check(page.evaluate(fire, 10009) is True and screen(page) == "home", "Tizen BACK 10009 pops the screen")
        page.keyboard.press("Backspace")
        check(page.evaluate("() => TV.dialogOpen()"), "Backspace acts as Back on the desktop")
        page.keyboard.press("Escape")
        check(page.evaluate(fire, 10182) is True and page.evaluate("() => TV.exited === true"), "EXIT 10182 exits immediately")

        print("fake Tizen runtime")
        page2 = ctx.new_page()
        page2.on("pageerror", lambda e: errors.append("pageerror(tizen): %s" % e))
        page2.add_init_script("""window.__reg = []; window.__exit = 0;
          window.tizen = { tvinputdevice: { registerKey: function (n) { if (n === 'ColorF2Yellow') throw new Error('unsupported'); window.__reg.push(n); } },
                           application: { getCurrentApplication: function () { return { exit: function () { window.__exit += 1; } }; } } };""")
        page2.goto(URL)
        reg = page2.evaluate("() => window.__reg")
        check(len(reg) == 17 and "MediaPlayPause" in reg and "9" in reg and "Exit" in reg, "registers 18 Tizen keys, one failure is survived (%d ok)" % len(reg))
        page2.keyboard.press("Escape"); page2.keyboard.press("ArrowRight"); page2.keyboard.press("Enter")
        check(page2.evaluate("() => window.__exit") == 1, "exit uses tizen.application.getCurrentApplication().exit()")
        page2.close()

        print("scaled preview")
        page3 = ctx.new_page()
        page3.set_viewport_size({"width": 1280, "height": 800})
        page3.goto(URL)
        r = page3.evaluate("() => { const r = document.querySelector('.tv-stage').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }")
        check(r == [0, 40, 1280, 720], "stage scales to fit and is centred in a 1280x800 window %s" % r)
        explore(page3, "home @1280x800")
        page3.screenshot(path=str(SHOTS / "12-scaled-1280x800.png"))
        page3.close()

        browser.close()

    print("")
    if errors:
        print("CONSOLE / PAGE ERRORS:")
        for e in errors:
            print("  " + e)
        sys.exit(1)
    print("ALL PASSED: %d checks, no console errors. Screenshots: %s" % (len(passed), SHOTS))


if __name__ == "__main__":
    main()
