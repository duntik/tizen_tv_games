#!/usr/bin/env python3
"""End-to-end test of «Гео» on one TV, without the hub. Keyboard only.

    python3 tests/test_game.py           # run + write screenshots to shots/

Opens src/index.html from file:// at 1920x1080 and drives it with arrows, Enter, Escape (= Back)
and digits. The hub address points at a closed localhost port, so the hub is "absent".
page.evaluate() is used only to READ state (which answer is right) and, in the clearly marked
"gallery" part at the end, to put specific countries on screen for screenshots.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DEAD_HUB = "http://127.0.0.1:8804"          # nothing listens here during this test
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + DEAD_HUB
SHOTS = ROOT / "shots"
ARROWS = {"left": "ArrowLeft", "right": "ArrowRight", "up": "ArrowUp", "down": "ArrowDown"}

passed = []
errors = []
requests = []


def check(cond, name, extra=""):
    if not cond:
        raise AssertionError("FAIL: " + name + ((" -- " + str(extra)) if extra else ""))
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


def shot(page, name, wait=380):
    page.wait_for_timeout(wait)
    page.screenshot(path=str(SHOTS / (name + ".png")))


JS_LAYOUT = """() => {
  // every visible text in the current screen / dialog: font size, and whether it sticks out of the safe area
  const root = document.querySelector('.tv-dialog-layer') || TV.current().root, out = {min: 999, minText: '', outside: [], hints: !!TV.current().root.querySelector('.tv-hints .tv-hint')};
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode.textContent.trim(); if (!t) continue;
    const el = w.currentNode.parentElement, cs = getComputedStyle(el);
    if (el.closest('svg') || cs.visibility === 'hidden' || cs.display === 'none' || el.closest('.is-hidden')) continue;
    const r = document.createRange(); r.selectNodeContents(w.currentNode); const b = r.getBoundingClientRect();
    if (!b.width) continue;
    const fs = parseFloat(cs.fontSize);
    if (fs < out.min) { out.min = fs; out.minText = t.slice(0, 30); }
    if (b.left < 90 || b.right > 1830 || b.top < 44 || b.bottom > 1040) out.outside.push(t.slice(0, 30) + ' @' + Math.round(b.left) + ',' + Math.round(b.top) + '-' + Math.round(b.right) + ',' + Math.round(b.bottom));
  }
  return out;
}"""


def layout_ok(page, label):
    page.wait_for_timeout(300)
    info = page.evaluate(JS_LAYOUT)
    check(info["min"] >= 28, "%s: no text under 28px (smallest %s)" % (label, info["min"]), info["minText"])
    check(not info["outside"], "%s: all text inside the safe area" % label, info["outside"][:4])
    check(info["hints"], "%s: key hints footer present" % label)


def st(page, expr):
    return page.evaluate("() => { const s = GeoUI.screens.game.st; return %s; }" % expr)


def store(page, key):
    return page.evaluate("(k) => TV.store.get(k, null)", key)


def answer(page, right=True, how="digit"):
    """Answer the current question. how: 'digit' or 'arrows'."""
    correct = st(page, "s.qs[s.i].correct")
    pick = correct if right else (correct + 1) % 4
    if how == "digit":
        page.keyboard.press(str(pick + 1))
    else:
        at = page.evaluate("() => Number(TV.focused().getAttribute('data-value'))")
        for _ in range(abs(pick - at)):
            page.keyboard.press("ArrowDown" if pick > at else "ArrowUp")
        check(page.evaluate("() => Number(TV.focused().getAttribute('data-value'))") == pick, "arrows put the focus on option %d" % (pick + 1)) if how == "arrows-checked" else None
        page.keyboard.press("Enter")
    return pick


def skip_reveal(page):
    page.wait_for_timeout(520)
    page.keyboard.press("Enter")
    page.wait_for_timeout(120)


def play_round(page, plan, how="digit"):
    """plan: list of booleans (right / wrong). Returns the list of iso codes asked."""
    isos = []
    for i, right in enumerate(plan):
        check(st(page, "s.i") == i and not st(page, "s.locked"), "question %d is open" % (i + 1))
        isos.append(st(page, "s.qs[s.i].iso"))
        answer(page, right, how)
        check(st(page, "s.locked"), "question %d locked after the answer" % (i + 1))
        skip_reveal(page)
    return isos


def open_free(page, type_index, region=None, diff=None):
    """From home: Свободная игра -> optional region/difficulty -> type tile -> game."""
    check(screen(page) == "home", "at home")
    page.evaluate("() => 0")
    go_to(page, "free"); page.keyboard.press("Enter")
    check(screen(page) == "setup", "setup screen opened")
    if region:
        go_to(page, "region-" + region); page.keyboard.press("Enter")
    if diff:
        go_to(page, "diff-" + diff); page.keyboard.press("Enter")
    go_to(page, "type-" + type_index)
    page.keyboard.press("Enter")
    check(screen(page) == "game", "game started")


def go_to(page, data_id):
    """Move the focus to the element with this data-id using arrow keys only (BFS over real presses)."""
    if focus_id(page) == data_id:
        return
    page.evaluate(JS_TAG)
    target = page.evaluate("(id) => { const el = TV.current().root.querySelector('[data-id=\"' + id + '\"]') || (document.querySelector('.tv-dialog-layer [data-id=\"' + id + '\"]')); return el ? el.getAttribute('data-tid') : null; }", data_id)
    assert target, "no element with data-id=%s" % data_id
    # greedy geometric walk, then verify
    for _ in range(40):
        if cur(page) == target:
            return
        d = page.evaluate("""(tid) => { const a = TV.focused().getBoundingClientRect(), b = document.querySelector('[data-tid="' + tid + '"]').getBoundingClientRect();
          const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
          const vertical = b.bottom <= a.top + 4 || b.top >= a.bottom - 4;
          return vertical ? (dy > 0 ? 'down' : 'up') : (dx > 0 ? 'right' : 'left'); }""", target)
        before = cur(page)
        page.keyboard.press(ARROWS[d])
        if cur(page) == before:
            alt = {"down": "right", "up": "left", "right": "down", "left": "up"}[d]
            page.keyboard.press(ARROWS[alt])
    assert cur(page) == target, "could not reach data-id=%s with arrows (at %s)" % (data_id, focus_id(page))


def new_page(browser, storage=None):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()

    def on_console(m):
        if m.type == "error":
            text = m.text
            if "ERR_CONNECTION_REFUSED" in text or "Failed to load resource" in text:
                return                                  # the absent hub; the request list is checked separately
            errors.append(text)
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.goto(URL)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    return ctx, page


def main():
    SHOTS.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page = new_page(browser)

        print("== home, hub absent")
        page.wait_for_timeout(900)
        check(focus_id(page) == "daily", "home: «Игра дня» has the focus first")
        check("Недоступно" in page.inner_text('[data-id="party"]'), "home: phone mode shown as unavailable with an explanation", page.inner_text('[data-id="party"]'))
        layout_ok(page, "home")
        shot(page, "01-home")
        explore(page, "home")
        go_to(page, "party"); page.keyboard.press("Enter")
        page.wait_for_selector(".tv-dialog", timeout=6000)
        check("Хаб не отвечает" in page.inner_text(".tv-dialog"), "phone mode without hub: explanation dialog")
        layout_ok(page, "hub dialog")
        shot(page, "02-home-no-hub-dialog")
        explore(page, "hub dialog")
        page.keyboard.press("Escape")
        check(page.locator(".tv-dialog").count() == 0 and screen(page) == "home", "Back closes the dialog, still at home")
        page.keyboard.press("Escape")
        page.wait_for_selector(".tv-dialog")
        check("Выйти" in page.inner_text(".tv-dialog"), "Back at home asks before exit")
        shot(page, "03-home-exit-dialog")
        page.keyboard.press("Escape")
        check(page.locator(".tv-dialog").count() == 0, "exit dialog closed with Back")

        print("== how to play, settings, empty statistics")
        go_to(page, "howto"); page.keyboard.press("Enter")
        check(screen(page) == "howto", "how-to opened")
        layout_ok(page, "howto"); shot(page, "04-howto"); explore(page, "howto")
        page.keyboard.press("Enter")
        check(screen(page) == "home" and focus_id(page) == "howto", "OK on «Понятно» returns home, focus restored")
        go_to(page, "settings"); page.keyboard.press("Enter")
        check(screen(page) == "settings", "settings opened")
        layout_ok(page, "settings"); explore(page, "settings")
        check(focus_id(page) == "sound", "settings: sound row focused")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is False and "выключен" in page.inner_text('[data-id="sound"]'), "sound switched off")
        page.keyboard.press("Enter")
        check(page.evaluate("() => TV.sound()") is True, "sound switched on again")
        go_to(page, "timer")
        for want in ("20 секунд", "без таймера", "10 секунд"):
            page.keyboard.press("Enter")
            check(want in page.inner_text('[data-id="timer"]'), "timer setting -> " + want)
        check(store(page, "settings")["timer"] == 10, "timer setting persisted")
        page.wait_for_timeout(2800)
        check("не отвечает" in page.inner_text('[data-id="hub"]'), "settings: hub status = не отвечает")
        check("встроенные" in page.inner_text(".set-info"), "settings: data source = bundled")
        shot(page, "05-settings")
        page.keyboard.press("Escape")
        go_to(page, "stats"); page.keyboard.press("Enter")
        check(screen(page) == "stats", "stats opened")
        layout_ok(page, "stats empty"); shot(page, "06-stats-empty"); explore(page, "stats")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from stats")

        print("== free play: a perfect round (flags, easy), digits")
        go_to(page, "free"); page.keyboard.press("Enter")
        check(screen(page) == "setup", "setup opened")
        layout_ok(page, "setup"); explore(page, "setup")
        go_to(page, "region-europe"); page.keyboard.press("Enter")
        go_to(page, "diff-easy"); page.keyboard.press("Enter")
        check(store(page, "settings")["region"] == "europe" and store(page, "settings")["diff"] == "easy", "region and difficulty saved")
        shot(page, "07-setup")
        go_to(page, "type-flag"); page.keyboard.press("Enter")
        check(screen(page) == "game", "game started from the type tile")
        check(st(page, "s.qs.length") == 10 and st(page, "s.seconds") == 10, "10 questions, 10 s timer from settings")
        check(st(page, "s.qs.every(q => q.kind === 'flag' && GeoCore.country(q.iso).region === 'europe')"), "all questions are European flags")
        layout_ok(page, "question"); shot(page, "08-question-flag")
        explore(page, "question")
        check(page.locator(".q-opts [data-focus]").count() == 4, "four answers")
        isos = []
        for i in range(10):
            isos.append(st(page, "s.qs[s.i].iso"))
            answer(page, True, "digit")
            if i == 0:
                check(page.locator(".q-opts .is-good").count() == 1 and page.locator(".q-opts .is-bad").count() == 0, "right answer turns green")
                check(page.locator(".clue-answer.is-on").count() == 1, "country named after the answer")
                shot(page, "09-answer-right", 450)
            skip_reveal(page)
        page.wait_for_function("() => TV.current().name === 'result'")
        res_text = page.inner_text(".res").lower()
        check("10 из 10" in res_text and "новый рекорд" in res_text, "result: 10 of 10 and a new record", res_text[:200])
        rec = store(page, "records")["flag"]
        check(1000 <= rec <= 1500, "score within 1000..1500 for a perfect easy round (%s)" % rec)
        check(page.locator(".res-cell.is-ok").count() == 10, "result strip: ten green flags")
        layout_ok(page, "result win"); shot(page, "10-result-win"); explore(page, "result")
        check(len(set(isos)) == 10, "ten different countries")

        print("== again: a lost round with arrows + OK, weak spots")
        check(focus_id(page) == "again", "result: «Ещё раз» focused")
        page.keyboard.press("Enter")
        check(screen(page) == "game" and st(page, "s.i") == 0, "«Ещё раз» starts a new round")
        missed = []
        for i in range(10):
            missed.append(st(page, "s.qs[s.i].iso"))
            answer(page, False, "arrows")
            if i == 0:
                check(page.locator(".q-opts .is-bad").count() == 1 and page.locator(".q-opts .is-good").count() == 1, "wrong answer red, right one green")
                shot(page, "11-answer-wrong", 450)
            skip_reveal(page)
        page.wait_for_function("() => TV.current().name === 'result'")
        res_text = page.inner_text(".res").lower()
        check("0 из 10" in res_text and "стоит повторить" in res_text and "новый рекорд" not in res_text, "result: 0 of 10, no record, list of misses")
        check(store(page, "records")["flag"] == rec, "record unchanged after a worse round")
        weak = store(page, "weak")
        check(sorted(weak.keys()) == sorted(missed), "weak spots = the ten missed countries")
        layout_ok(page, "result lose"); shot(page, "12-result-lose")
        go_to(page, "menu"); page.keyboard.press("Enter")
        check(screen(page) == "home", "«В меню» returns home")
        go_to(page, "stats"); page.keyboard.press("Enter")
        check(page.locator(".weak").count() == 10 and "50%" in page.inner_text(".cols"), "stats: weak spots listed, 50% correct")
        layout_ok(page, "stats"); shot(page, "13-stats")
        page.keyboard.press("Enter")
        check(screen(page) == "home", "OK on «Назад» returns home")

        print("== timer: pause on Back, time out")
        go_to(page, "free"); page.keyboard.press("Enter")
        go_to(page, "region-world"); page.keyboard.press("Enter")
        go_to(page, "diff-medium"); page.keyboard.press("Enter")
        go_to(page, "type-mix"); page.keyboard.press("Enter")
        check(screen(page) == "game", "mix game started")
        kinds = st(page, "s.qs.map(q => q.kind)")
        check(len(set(kinds)) >= 4, "mix has at least four kinds of questions", kinds)
        page.wait_for_timeout(1200)
        page.keyboard.press("Escape")
        page.wait_for_selector(".tv-dialog")
        check("Прервать игру" in page.inner_text(".tv-dialog"), "Back during a question asks before leaving")
        n1 = page.inner_text(".q-top .tv-num")
        layout_ok(page, "quit dialog"); shot(page, "14-quit-dialog")
        page.wait_for_timeout(2300)
        check(page.inner_text(".q-top .tv-num") == n1, "timer is paused while the dialog is open (%s)" % n1)
        page.keyboard.press("Enter")                 # «Играть дальше»
        check(page.locator(".tv-dialog").count() == 0 and screen(page) == "game", "«Играть дальше» closes the dialog")
        page.wait_for_timeout(1300)
        check(int(page.inner_text(".q-top .tv-num")) < int(n1), "timer runs again")
        page.wait_for_function("() => document.querySelector('.q-top .tv-num.is-urgent')", timeout=9000)
        shot(page, "15-question-urgent", 100)
        page.wait_for_function("() => GeoUI.screens.game.st.locked", timeout=9000)
        check("Время вышло" in page.inner_text(".q-prompt") and st(page, "s.results[0].ok") is False, "no answer in time counts as wrong")
        shot(page, "16-time-out", 300)
        page.keyboard.press("Escape")                # Back during the reveal
        page.wait_for_selector(".tv-dialog")
        page.wait_for_timeout(3300)
        check(st(page, "s.i") == 0, "the round does not move on under the dialog")
        page.keyboard.press("Escape")                # Back closes the dialog = keep playing
        page.wait_for_timeout(200)
        check(screen(page) == "game" and st(page, "s.i") == 1 and not st(page, "s.locked"), "after closing the dialog the next question is asked")
        games_before = store(page, "stats")["games"]
        page.keyboard.press("Escape"); page.wait_for_selector(".tv-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")   # «Выйти»
        check(screen(page) == "setup", "«Выйти» goes back to the setup screen")
        check(store(page, "stats")["games"] == games_before, "an abandoned round is not counted")
        page.wait_for_timeout(1500)
        check(screen(page) == "setup" and not errors, "nothing fires after leaving the round")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from setup")

        print("== game of the day: determinism, first result counts")
        go_to(page, "daily"); page.keyboard.press("Enter")
        check(screen(page) == "game" and st(page, "s.p.mode") == "daily" and st(page, "s.seconds") == 15, "daily game: fixed 15 s timer")
        daily_a = st(page, "JSON.stringify(s.qs.map(q => [q.kind, q.iso, q.ids, q.options]))")
        layout_ok(page, "daily question")
        plan = [True, True, False, True, True, True, False, True, True, True]
        play_round(page, plan)
        page.wait_for_function("() => TV.current().name === 'result'")
        check("8 из 10" in page.inner_text(".res") and "день подряд" in page.inner_text(".res"), "daily result: 8 of 10, day streak shown")
        d = store(page, "daily")
        check(d["right"] == 8 and d["streak"] == 1 and d["score"] > 0, "daily result stored", d)
        layout_ok(page, "result daily"); shot(page, "17-result-daily")
        go_to(page, "menu"); page.keyboard.press("Enter")
        check("Сегодня" in page.inner_text('[data-id="daily"]') and "8 из 10" in page.inner_text('[data-id="daily"]'), "home tile shows today's result")
        shot(page, "18-home-after-daily")

        print("== reload: records, statistics and the daily game persist")
        page.reload()
        page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        check(store(page, "records")["flag"] == rec and store(page, "stats")["games"] == 3, "records and statistics survive a reload")
        check("8 из 10" in page.inner_text('[data-id="daily"]'), "daily result survives a reload")
        check(focus_id(page) == "free", "once the daily game is played, the focus starts on free play")
        go_to(page, "daily"); page.keyboard.press("Enter")
        daily_b = st(page, "JSON.stringify(s.qs.map(q => [q.kind, q.iso, q.ids, q.options]))")
        check(daily_a == daily_b, "the daily round is the same after a reload")
        play_round(page, [True] * 10)
        page.wait_for_function("() => TV.current().name === 'result'")
        check("тренировка" in page.inner_text(".res").lower(), "second daily attempt is marked as practice")
        check(store(page, "daily")["right"] == 8, "second attempt does not replace the result of the day")
        page.keyboard.press("Escape")
        check(screen(page) == "home", "Back from the result goes home (not into the finished round)")

        # a fresh profile gets the same daily round
        ctx2, page2 = new_page(browser)
        page2.keyboard.press("Enter")
        check(screen(page2) == "game", "fresh profile: daily started with OK on the first tile")
        daily_c = page2.evaluate("() => JSON.stringify(GeoUI.screens.game.st.qs.map(q => [q.kind, q.iso, q.ids, q.options]))")
        check(daily_c == daily_a, "another TV (fresh profile) gets the same daily round")
        tomorrow = page2.evaluate("() => JSON.stringify(GeoCore.makeRound({type:'mix', region:'world', diff:'medium', count:10, daily:true, rng: TV.rng('geo-daily-' + (TV.dayNumber() + 1))}).map(q => [q.kind, q.iso]))")
        check(tomorrow != json.dumps([[q[0], q[1]] for q in json.loads(daily_a)], separators=(",", ":")), "tomorrow's round is different")
        ctx2.close()

        print("== every type and region starts; short rounds")
        for typ, region, diff in (("shape", "africa", "hard"), ("capital", "asia", "medium"), ("map", "america", "hard"), ("shape", "oceania", "easy")):
            go_to(page, "free"); page.keyboard.press("Enter")
            go_to(page, "region-" + region); page.keyboard.press("Enter")
            go_to(page, "diff-" + diff); page.keyboard.press("Enter")
            if typ == "shape" and region == "oceania":
                check("раунд короче" in page.inner_text('[data-id="type-shape"]'), "setup warns about a short round")
                shot(page, "19-setup-short-round")
            go_to(page, "type-" + typ); page.keyboard.press("Enter")
            n = st(page, "s.qs.length")
            check(n == (3 if region == "oceania" else 10), "%s / %s / %s: %d questions" % (typ, region, diff, n))
            check(st(page, "s.qs.every(q => GeoCore.country(q.iso).region === '%s')" % region), "%s / %s: region respected" % (typ, region))
            layout_ok(page, "question %s %s" % (typ, region))
            if region == "oceania":
                play_round(page, [True, False, True])
                page.wait_for_function("() => TV.current().name === 'result'")
                check("2 из 3" in page.inner_text(".res"), "short round result: 2 of 3")
                layout_ok(page, "result short")
                go_to(page, "menu"); page.keyboard.press("Enter")
            else:
                play_round(page, [True, False])
                page.keyboard.press("Escape"); page.wait_for_selector(".tv-dialog")
                page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
                check(screen(page) == "setup", "left the round")
                page.keyboard.press("Escape")
            check(screen(page) == "home", "back at home")

        print("== settings: reset statistics")
        go_to(page, "settings"); page.keyboard.press("Enter")
        go_to(page, "reset"); page.keyboard.press("Enter")
        page.wait_for_selector(".tv-dialog"); shot(page, "20-reset-dialog")
        page.keyboard.press("Escape")
        check(store(page, "stats") is not None, "Back keeps the statistics")
        page.keyboard.press("Enter"); page.wait_for_selector(".tv-dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(store(page, "stats") is None and store(page, "records") is None and store(page, "weak") is None, "statistics reset")
        page.keyboard.press("Escape")

        print("== no errors, no network except the hub address")
        check(not errors, "no console errors / page errors", errors[:3])
        foreign = sorted(set(u for u in requests if not u.startswith("file://") and not u.startswith(DEAD_HUB + "/")))
        check(not foreign, "no network requests except to the hub address", foreign[:5])
        hub_hits = sorted(set(u.split("?")[0] for u in requests if u.startswith(DEAD_HUB)))
        print("      requests to the (absent) hub:", hub_hits)
        check(all(u in (DEAD_HUB + "/health", DEAD_HUB + "/packs/countries.json") for u in hub_hits), "the hub is only asked for /health and the pack")

        print("== gallery: specific countries on screen for the screenshots (state set from the test)")
        page.wait_for_timeout(2600)
        gallery(page)
        check(not errors, "no console errors in the gallery", errors[:3])

        ctx.close()
        # scaled stage
        ctx3 = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        p3 = ctx3.new_page(); p3.goto(URL); p3.wait_for_timeout(1200)
        p3.screenshot(path=str(SHOTS / "39-scaled-1280x720.png"))
        ctx3.close()
        browser.close()
    print("\nOK: %d checks passed" % len(passed))


def gallery(page):
    """Screenshots of particular cases. Not a behaviour test: the question is put in place with evaluate()."""
    page.evaluate("() => TV.go('game', {mode: 'free', type: 'mix', region: 'world', diff: 'hard'})")
    cases = [
        ("21-q-shape-italy", "shape", "IT", "hard", False), ("22-q-shape-russia", "shape", "RU", "medium", False),
        ("23-q-map-europe", "map", "CZ", "hard", False), ("24-q-map-world-russia", "map", "RU", "easy", False),
        ("25-q-map-marker-malta", "map", "MT", "hard", False), ("26-q-map-oceania-marker", "map", "TO", "medium", False),
        ("27-q-map-americas", "map", "BR", "medium", True), ("28-q-capital", "cap", "KZ", "hard", False),
        ("29-q-capital-reverse", "capr", "AU", "medium", True), ("30-q-flag-hard-lookalikes", "flag", "IE", "hard", False),
        ("31-q-long-names", "capr", "CF", "hard", False), ("32-q-capital-long", "cap", "VC", "hard", True),
        ("33-q-flag-nepal", "flag", "NP", "easy", False), ("34-q-map-africa", "map", "CD", "hard", True),
        ("35-q-shape-chile", "shape", "CL", "medium", False), ("36-q-shape-usa", "shape", "US", "medium", True),
    ]
    for name, kind, iso, diff, reveal in cases:
        page.evaluate("""([kind, iso, diff]) => { const g = GeoUI.screens.game, s = g.st; if (s.nextT) { s.nextT.stop(); s.nextT = null; }
            s.locked = false; s.qs[s.i] = GeoCore.makeQuestion(kind, iso, diff, TV.rng('gallery-' + iso)); g.ask(); }""", [kind, iso, diff])
        info = page.evaluate(JS_LAYOUT)
        check(info["min"] >= 28 and not info["outside"], "gallery %s: text sizes and safe area" % name, info)
        over = page.evaluate("""() => Array.from(document.querySelectorAll('.q-opts .tv-tile-title')).filter(e => e.scrollWidth > e.clientWidth + 1 || e.parentElement.scrollHeight > e.parentElement.clientHeight + 1).map(e => e.textContent)""")
        check(not over, "gallery %s: answers fit their tiles" % name, over)
        if reveal:
            page.keyboard.press(str(page.evaluate("() => GeoUI.screens.game.st.qs[GeoUI.screens.game.st.i].correct") + 1))
            shot(page, name, 500)
        else:
            shot(page, name, 420)
    page.evaluate("() => { const s = GeoUI.screens.game.st; if (s.nextT) { s.nextT.stop(); } s.done = true; TV.home(); }")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as e:
        print(str(e))
        print("console errors:", errors[:5])
        sys.exit(1)
